import type { Hint } from "src/types/Hint";
import type { Route } from "src/types/Route";

/** Refuses every input when the end of the path is only known while the program runs, as nobody knows its names then. */
export type LostNames<R extends Route> =
  true extends EndsOpen<R>
    ? Hint<"Nobody knows this path. Write it out, keep it with <const Path extends string>, or name the call: helper<typeof get>(...)">
    : unknown;

/** Only where the end can be anything, one more colon fits as well. */
type EndsOpen<R extends Route> = R extends unknown
  ? `${R}:` extends R
    ? true
    : false
  : never;
