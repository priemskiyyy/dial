import type { CallTree } from "src/types/CallTree";
import type { CallName } from "src/types/testing/CallName";

/**
 * What came of a stress.
 *
 * @example
 * ```ts
 * const { problems, answers }: StressReport = await stress(prints, options).run();
 *
 * expect(problems).toEqual([]);
 * ```
 */
export type StressReport<T extends CallTree = CallTree> = {
  /**
   * Whatever `act` or `check` threw, or the test itself got wrong, and in how many runs. Nothing in here means that all is well.
   *
   * `run` is the lowest run that had it. There is none when it came from `check`.
   */
  problems: { message: string; times: number; run?: number | undefined }[];
  /** How often each answer came, for each call. An `unavailable` stands in here with its reason. */
  answers: { [Name in CallName<T>]?: { [answer: string]: number } };
  /** How many calls your code made. */
  calls: number;
  /** How many requests reached the company. More than the calls, as Dial tries again. */
  requests: number;
  /** How many things the company really did. */
  done: number;
  /** How many calls with a key were done, although their answer was `unavailable`. Only the same key again finds them. */
  unheard: number;
  /** How long a call took with all of its tries, in milliseconds: half of them at most, 95 of 100 at most, and the longest. */
  waited: { half: number; most: number; longest: number };
  /** How long all of it took, in milliseconds. */
  took: number;
  times: number;
  atOnce: number;
  seed: string;
};
