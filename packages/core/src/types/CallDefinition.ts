import type { ErrorNames } from "src/types/ErrorNames";
import type { CheckedBody } from "src/types/internal/CheckedBody";
import type { CheckedErrors } from "src/types/internal/CheckedErrors";
import type { CheckedHeaders } from "src/types/internal/CheckedHeaders";
import type { CheckedInput } from "src/types/internal/CheckedInput";
import type { Route } from "src/types/Route";
import type { StandardSchema } from "src/types/StandardSchema";

/**
 * What `call()` is told beside the route.
 *
 * @example
 * ```ts
 * call("POST /prints", { input: NewPrint, output: Print, errors: { 402: "no money" }, key: "required" });
 * ```
 */
export type CallDefinition<
  R extends Route,
  Input extends StandardSchema | undefined,
  Output extends StandardSchema,
  Errors extends ErrorNames,
  Key extends "required" | undefined,
  Body extends "form" | undefined = undefined,
  Head extends StandardSchema | undefined = undefined,
> = {
  /** The fields that do not stand in the path. For `GET` they go into the address, else into the body. A list in an address or a form is its field once for each value. */
  input?: (Input & CheckedInput<R, Input, Body>) | undefined;
  /** `"form"` where they take a form and no JSON, as Stripe and Twilio do. */
  body?: (Body & CheckedBody<R, Body>) | undefined;
  /** What a good answer looks like. Another shape is thrown. */
  output: Output;
  /** What you read in the headers of a good answer, such as the `location` of an upload. The answer then has `headers` beside its `data`. Their names are in lower case. */
  headers?: (Head & CheckedHeaders<Head>) | undefined;
  /** The statuses you can act on, each with the name that you get for it. `{ name, data }` gives you what comes with it as well. */
  errors?: (Errors & CheckedErrors<Errors>) | undefined;
  /** `"required"` where doing it twice would cost something. Every caller then passes a key, and only so it is tried again. */
  key?: Key | undefined;
};
