import type { Call } from "src/types/Call";
import type { Caller } from "src/types/Caller";
import type { CallTree } from "src/types/CallTree";
import type { DescribedApi } from "src/types/internal/DescribedApi";

/**
 * A company that you can call: the tree of its calls, each of them ready.
 *
 * @example
 * ```ts
 * const prints: Dial<typeof calls> = dial({ url, auth, calls });
 * ```
 */
export type Dial<T extends CallTree = CallTree> = Callers<T> & DescribedApi<T>;

type Callers<T extends CallTree> = {
  [Name in keyof T]: T[Name] extends Call
    ? Caller<T[Name]>
    : T[Name] extends CallTree
      ? Callers<T[Name]>
      : // Of any API, nobody knows which calls there are.
        unknown;
};
