import type { CallDefinition } from "src/types/CallDefinition";
import type { Described } from "src/types/Described";
import type { ErrorNames } from "src/types/ErrorNames";
import type { RuntimeCall } from "src/types/internal/RuntimeCall";
import type { Route } from "src/types/Route";
import type { StandardSchema } from "src/types/StandardSchema";
import { NAME } from "src/utils/constants/NAME";
import { readNamed } from "src/utils/internal/readNamed";

/**
 * Describes one call that you use: where it goes, what goes in, what comes back, and which errors you can act on.
 *
 * @example
 * ```ts
 * const get = call("GET /prints/:print", { output: Print, errors: { 404: "not found" } });
 * ```
 */
export function call<
  const R extends Route,
  Output extends StandardSchema,
  Input extends StandardSchema | undefined = undefined,
  const Errors extends ErrorNames = Record<never, never>,
  Key extends "required" | undefined = undefined,
  Body extends "form" | undefined = undefined,
  Head extends StandardSchema | undefined = undefined,
>(
  route: R,
  definition: CallDefinition<R, Input, Output, Errors, Key, Body, Head>,
): Described<R, Input, Output, Errors, Key, Head>;

export function call(
  route: Route,
  {
    input,
    body,
    output,
    headers,
    errors = {},
    key,
  }: Pick<RuntimeCall, "output"> & Partial<RuntimeCall>,
): RuntimeCall {
  if (!/^(?:GET|POST|PUT|PATCH|DELETE) \/[^#]*$/.test(route)) {
    throw new Error(
      `${NAME}: "${route}" is not a route. Write it like "GET /prints/:print".`,
    );
  }

  for (const one of Object.values(errors)) {
    const { name } = readNamed(one);

    if (name === "ok" || name === "unavailable") {
      throw new Error(
        `${NAME}: ${route} names an error "${name}", which is an answer of every call already.`,
      );
    }
  }

  return {
    route,
    input,
    body,
    output,
    headers,
    errors,
    key,
    next: undefined,
  };
}
