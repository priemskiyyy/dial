import type { Call } from "src/types/Call";
import type { ErrorNames } from "src/types/ErrorNames";
import type { RuntimeCall } from "src/types/internal/RuntimeCall";
import type { NextPage } from "src/types/NextPage";
import type { SchemaOutput } from "src/types/SchemaOutput";
import type { StandardSchema } from "src/types/StandardSchema";
import { NAME } from "src/utils/constants/NAME";

/**
 * A list that comes in pages. `next` finds the address of the next page in a page, or in the headers beside it, and says `null` on the last one.
 *
 * The call then also has `.all()`, which goes through every page.
 *
 * @example
 * ```ts
 * const list = pages(call("GET /prints", { input: Filter, output: Page }), ({ next }) => next);
 * ```
 */
export function pages<
  R extends `GET /${string}`,
  Input extends StandardSchema | undefined,
  Output extends StandardSchema,
  Errors extends ErrorNames,
  Head extends StandardSchema | undefined,
>(
  one: Call<R, Input, Output, Errors, undefined, undefined, Head>,
  next: NextPage<SchemaOutput<Output>>,
): Call<
  R,
  Input,
  Output,
  Errors,
  undefined,
  NextPage<SchemaOutput<Output>>,
  Head
>;

export function pages(one: RuntimeCall, next: NextPage<unknown>): RuntimeCall {
  if (!one.route.startsWith("GET ")) {
    throw new Error(
      `${NAME}: ${one.route} cannot have pages. The next page is an address, and only a GET is nothing but its address.`,
    );
  }

  if (one.key !== undefined) {
    throw new Error(
      `${NAME}: ${one.route} cannot have pages and a key. A key names one request, and each page is another one.`,
    );
  }

  return { ...one, next };
}
