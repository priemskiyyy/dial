import type { Duration } from "src/types/Duration";
import type { Fields } from "src/types/internal/Fields";
import type { Unavailable } from "src/types/Unavailable";
import { REASONS } from "src/utils/constants/REASONS";
import { isFields } from "src/utils/internal/isFields";
import { parseDuration } from "src/utils/internal/parseDuration";
import { isReason } from "src/utils/internal/testing/isReason";

const isDuration = (value: unknown): value is Duration =>
  typeof value === "string" && /^\d/.test(value);

/** Whether somebody who faked an `unavailable` said everything that a real one says. */
export const readUnavailable = (
  said: Fields,
  refuse: (problem: string) => Error,
): Unavailable => {
  const { because, again } = said;

  if (!isReason(because)) {
    throw refuse(`"because" is one of ${Object.keys(REASONS).join(", ")}`);
  }

  if (!isFields(again) || !isDuration(again["in"])) {
    throw refuse(`"again" is like { in: "1m" }`);
  }

  parseDuration(again["in"]);

  return { status: "unavailable", because, again: { in: again["in"] } };
};
