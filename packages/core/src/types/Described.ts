import type { Call } from "src/types/Call";
import type { ErrorNames } from "src/types/ErrorNames";
import type { Route } from "src/types/Route";
import type { StandardSchema } from "src/types/StandardSchema";

/**
 * What `call()` gives back: a `Call` with everything it was told. It is exported because a helper around `call()` has it in its own type.
 *
 * Inside `dial({ calls })`, TypeScript would fill what somebody left out from the type that is expected there, and not with its default. An omitted `errors` would then be "any status", and every match would lose its types. It cannot look through an `infer`, so the default stays.
 *
 * @example
 * ```ts
 * const get: Described<"GET /ping", undefined, typeof Pong, Record<never, never>, undefined> = call("GET /ping", { output: Pong });
 * ```
 */
export type Described<
  R extends Route,
  Input extends StandardSchema | undefined,
  Output extends StandardSchema,
  Errors extends ErrorNames,
  Key extends "required" | undefined,
  Head extends StandardSchema | undefined = undefined,
> = [Input, Errors, Key, Head] extends [
  infer I extends StandardSchema | undefined,
  infer E extends ErrorNames,
  infer K extends "required" | undefined,
  infer H extends StandardSchema | undefined,
]
  ? Call<R, I, Output, E, K, undefined, H>
  : never;
