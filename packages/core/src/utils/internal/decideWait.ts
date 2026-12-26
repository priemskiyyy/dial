import type { Attempt } from "src/types/internal/Attempt";

// A request of a user must not hang.
const LONGEST_WAIT = 5_000;

const FIRST_WAIT = 200;

/**
 * How many milliseconds to wait before the next try, or `null` when they ask for more than anybody should wait here.
 *
 * `chance` is between 0 and 1. It spreads the tries, so that a thousand servers do not come back together.
 */
export const decideWait = ({
  count,
  because,
  asked,
  chance,
}: Omit<Extract<Attempt, { type: "failed" }>, "type"> & {
  count: number;
  chance: number;
}) => {
  // Too busy is a matter of seconds, also when they do not say so.
  const seconds = asked ?? (because === "too busy" ? 1 : null);

  if (seconds === null) {
    const wait = FIRST_WAIT * 2 ** (count - 1);

    return Math.min(wait, LONGEST_WAIT) * (0.75 + chance / 2);
  }

  const wait = seconds * 1_000;

  if (wait > LONGEST_WAIT) {
    return null;
  }

  // Later by chance, but never earlier than they asked for.
  return wait * (1 + chance / 4);
};
