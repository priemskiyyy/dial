import type { ErrorNames } from "src/types/ErrorNames";
import type { NextPage } from "src/types/NextPage";
import type { Route } from "src/types/Route";
import type { StandardSchema } from "src/types/StandardSchema";

/**
 * One call as `call()` and `pages()` describe it. Nothing is sent before it is part of a `dial()`.
 *
 * @example
 * ```ts
 * const get: Call = call("GET /prints/:print", { output: Print });
 * ```
 */
export type Call<
  R extends Route = Route,
  Input extends StandardSchema | undefined = StandardSchema | undefined,
  Output extends StandardSchema = StandardSchema,
  Errors extends ErrorNames = ErrorNames,
  Key extends "required" | undefined = "required" | undefined,
  Next = NextPage<never> | undefined,
  Head extends StandardSchema | undefined = StandardSchema | undefined,
> = {
  route: R;
  input: Input;
  body: "form" | undefined;
  output: Output;
  headers: Head;
  errors: Errors;
  key: Key;
  next: Next;
};
