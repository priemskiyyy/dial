import type { Call } from "src/types/Call";
import type { CallTree } from "src/types/CallTree";
import type { FakeAnswer } from "src/types/testing/FakeAnswer";

/**
 * What a fake answers, call by call. What you leave out throws when somebody asks for it.
 *
 * @example
 * ```ts
 * const answers: FakeAnswers<typeof calls> = { prints: { get: () => print } };
 * ```
 */
export type FakeAnswers<T extends CallTree> = {
  [Name in keyof T]?:
    | (T[Name] extends Call
        ? FakeAnswer<T[Name]>
        : T[Name] extends CallTree
          ? FakeAnswers<T[Name]>
          : unknown)
    | undefined;
};
