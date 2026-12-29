import { ms, type Duration } from "@priemskiyyy/noon";
import { NAME } from "src/utils/constants/NAME";

// A timer counts in 32 bits. With one more it fires at once, so a long wait would become none.
const LONGEST = 2 ** 31 - 1;

const read = (duration: Duration) => {
  try {
    return ms(duration);
  } catch {
    return 0;
  }
};

/** Milliseconds. The type of a duration lets `"-1s"` and `"1e9d"` through, this does not. */
export const parseDuration = (duration: Duration) => {
  const milliseconds = read(duration);

  if (milliseconds > 0 && milliseconds <= LONGEST) {
    return milliseconds;
  }

  throw new Error(
    `${NAME}: "${duration}" is not a duration. Write it like "10s", at most 24 days.`,
  );
};
