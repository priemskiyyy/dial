import type { Duration } from "src/types/Duration";

/**
 * They did not answer, or not now. `again.in` says when it is worth asking once more.
 *
 * After a write, this does not mean that nothing happened: the line may have been cut behind it. Ask again with the same key.
 *
 * @example
 * ```ts
 * const answer: Unavailable = { status: "unavailable", because: "too busy", again: { in: "60s" } };
 * ```
 */
export type Unavailable = {
  status: "unavailable";
  because: "offline" | "too slow" | "too busy" | "broken";
  again: { in: Duration };
};
