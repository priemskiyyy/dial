import type { CallTree } from "src/types/CallTree";
import type { Dial } from "src/types/Dial";
import type { Samples } from "src/types/internal/Samples";
import type { FakeAnswers } from "src/types/testing/FakeAnswers";
import type { Sent } from "src/types/testing/Sent";

/**
 * What `attack()` plays, and what has to be true after every story.
 *
 * For several companies, say as the third what `act` gets: `Attack<{ prints: typeof calls }, Promise<void>, { prints: typeof prints }>`.
 *
 * @example
 * ```ts
 * const orderOnce: Attack<typeof calls, void> = {
 *   answers: () => ({ order: () => print }),
 *   act: (api) => orderPrint(api, { key: "job-1" }),
 *   check: ({ done }) => expect(done.length).toBeLessThan(2),
 * };
 * ```
 */
export type Attack<
  T extends CallTree = CallTree,
  Result = unknown,
  Api = Dial<T>,
> = {
  /** What the company answers when nothing goes wrong. Every story begins with a new one. */
  answers: () => FakeAnswers<T>;
  /** What the company sends beside a name, where a call describes it: `{ order: { "no money": { missing: 3 } } }`. Where two statuses have one name and other data, each is written under its status: `{ order: { 402: { missing: 3 } } }`. A schema cannot make that up, so a story that needs one and has none fails. */
  samples?: Samples<T> | undefined;
  /** Your code. It gets the API, and is told every story from its beginning. Write it before `check`, as TypeScript reads what it gives back from top to bottom. */
  act: (api: Api) => Result;
  /** Throws when something is wrong. An `expect` of your test library does. */
  check: (told: {
    /** What `act` gave back. */
    result: Awaited<Result>;
    /** Every call that was made, in the order they came. */
    sent: Sent<T>[];
    /** Every call that the company really did. One that it did before, for the same key, is not in here again. */
    done: Sent<T>[];
  }) => unknown;
  /** How many things go wrong in one story at most. The default is 2. */
  troubles?: number | undefined;
};
