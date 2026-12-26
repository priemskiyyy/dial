import type { CallTree } from "src/types/CallTree";
import type { Dial } from "src/types/Dial";
import type { DialOptions } from "src/types/DialOptions";
import type { FakeAnswers } from "src/types/testing/FakeAnswers";
import type { Sent } from "src/types/testing/Sent";
import type { Unavailable } from "src/types/Unavailable";

/**
 * What `stress()` does, and what has to be true at the end.
 *
 * For several companies, say as the third what `act` gets: `Stress<{ prints: typeof calls }, Promise<void>, { prints: typeof prints }>`.
 *
 * @example
 * ```ts
 * const manyOrders: Stress<typeof calls, void> = {
 *   answers: () => ({ order: () => print }),
 *   act: (api, run) => orderPrint(api, { key: `job-${run}` }),
 *   times: 1_000,
 *   atOnce: 50,
 * };
 * ```
 */
export type Stress<
  T extends CallTree = CallTree,
  Result = unknown,
  Api = Dial<T>,
> = {
  /** What the company answers when nothing goes wrong. Every stress begins with a new one. */
  answers: () => FakeAnswers<T>;
  /** Your code. The second argument is the number of the run, from 1. Write it before `check`, as in `attack`. */
  act: (api: Api, run: number) => Result;
  /** Throws when something is wrong. It is asked once, after the last run. */
  check?:
    | ((told: {
        /** What `act` gave back, in the order the runs ended. A run that threw is not in here. */
        results: Awaited<Result>[];
        /** Every request that reached the company, also when it was the same one again. */
        sent: Sent<T>[];
        /** Every call that the company really did. */
        done: Sent<T>[];
      }) => unknown)
    | undefined;
  /** How often `act` runs. The default is 100. */
  times?: number | undefined;
  /** How many of them at the same time. The default is 10. */
  atOnce?: number | undefined;
  /** How likely each trouble is, from 0 to 1. The default is 0.05 for each, and 0.01 for `"too slow"`. */
  troubles?: { [Because in Unavailable["because"]]?: number } | undefined;
  /** The same one brings the same trouble to the same requests. The default is `"dial"`. */
  seed?: string | undefined;
  /** What is different from the API itself, as a limit of 100 a minute makes a long stress. */
  client?: Pick<DialOptions, "limit" | "timeout" | "tries"> | undefined;
};
