import type { Named } from "src/types/internal/Named";
import type { PreparedCall } from "src/types/internal/PreparedCall";
import type { Told } from "src/types/internal/Told";
import { getMessage } from "src/utils/internal/getMessage";
import { findAt } from "src/utils/internal/testing/findAt";
import { readTold } from "src/utils/internal/testing/readTold";
import { WrongTest } from "src/utils/internal/testing/WrongTest";

/** What they say with this status. What comes with it stands in the samples, under the status or under the name. */
export const tellName = async (
  { path, name, call }: PreparedCall,
  { name: status, status: code, data }: Named,
  samples: object,
): Promise<Told> => {
  if (data === undefined) {
    return readTold(name, { ...call, errors: { [code]: status } }, { status });
  }

  const own = findAt(samples, [...path, `${code}`]);
  const sample = own === undefined ? findAt(samples, [...path, status]) : own;

  if (sample === undefined) {
    throw new WrongTest(
      `Nobody said what comes with "${status}". Write it into \`samples.${name}["${status}"]\`.`,
    );
  }

  try {
    return await readTold(
      name,
      { ...call, errors: { [code]: { name: status, data } } },
      { status, data: sample },
    );
  } catch (error) {
    throw new WrongTest(
      `${getMessage(error)}. Write what comes with ${code} into \`samples.${name}[${code}]\`.`,
    );
  }
};
