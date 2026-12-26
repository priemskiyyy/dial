import type { Duration } from "src/types/Duration";
import { NAME } from "src/utils/constants/NAME";

const UNITS = new Map([
  ["ms", 1],
  ["s", 1_000],
  ["m", 60_000],
  ["h", 3_600_000],
  ["d", 86_400_000],
]);

// A timer counts in 32 bits. With one more it fires at once, so a long wait would become none.
const LONGEST = 2 ** 31 - 1;

/** Milliseconds. The type of a duration lets `"-1s"` and `"1e9d"` through, this does not. */
export const parseDuration = (duration: Duration) => {
  const [, amount = "", unit = ""] =
    /^(\d+(?:\.\d+)?)([a-z]+)$/.exec(duration) ?? [];

  // "2.01s" is a little less than 2,010 for a computer, and a timer takes whole ones.
  const milliseconds = Math.round(
    Number.parseFloat(amount) * (UNITS.get(unit) ?? NaN),
  );

  if (milliseconds > 0 && milliseconds <= LONGEST) {
    return milliseconds;
  }

  throw new Error(
    `${NAME}: "${duration}" is not a duration. Write it like "10s", at most 24 days.`,
  );
};
