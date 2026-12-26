import type { Call } from "src/types/Call";
import type { GoodAnswer } from "src/types/internal/GoodAnswer";
import type { NamedAnswer } from "src/types/internal/NamedAnswer";
import type { Unavailable } from "src/types/Unavailable";

/**
 * Everything that a call can answer. What nobody can act on is not in here, it is thrown as a `DialError`.
 *
 * @example
 * ```ts
 * const get = call("GET /prints/:print", { output: Print, errors: { 404: "not found" } });
 *
 * type Got = Answer<typeof get>;
 * // { status: "ok"; data: Print } | { status: "not found" } | Unavailable
 * ```
 */
export type Answer<C extends Call> =
  | GoodAnswer<C["output"], C["headers"]>
  | NamedAnswer<C["errors"]>
  | Unavailable;
