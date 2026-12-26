import type { Fields } from "src/types/internal/Fields";
import type { PreparedCall } from "src/types/internal/PreparedCall";
import { findAt } from "src/utils/internal/testing/findAt";
import { readTold } from "src/utils/internal/testing/readTold";
import { WrongTest } from "src/utils/internal/testing/WrongTest";

type RuntimeFake = (
  input: Fields,
  request: Pick<PreparedCall, "key" | "page">,
) => unknown;

const isFake = (value: unknown): value is RuntimeFake =>
  typeof value === "function";

/** What the fakes of somebody's test say to this call. */
export const askFake = async (
  answers: object,
  { path, name, call, input, key, page }: PreparedCall,
) => {
  const answer = findAt(answers, path);

  if (!isFake(answer)) {
    throw new WrongTest(`Nobody said what ${name} answers.`);
  }

  return readTold(name, call, await answer(input, { key, page }));
};
