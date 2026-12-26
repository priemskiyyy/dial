import type { CallTree } from "src/types/CallTree";
import type { Dial } from "src/types/Dial";
import type { DialOptions } from "src/types/DialOptions";
import type { RuntimeOptions } from "src/types/internal/RuntimeOptions";
import { createCallers } from "src/utils/internal/createCallers";
import { createSender } from "src/utils/internal/createSender";
import { parseUrl } from "src/utils/internal/parseUrl";

/**
 * A company whose API you call. Every answer is checked, tried again where that is safe, and says plainly what happened.
 *
 * For servers only: a secret has no place in an app.
 *
 * @example
 * ```ts
 * export const prints = dial({
 *   url: "https://api.prints.test/v1",
 *   auth: bearer(env.PRINTS_SECRET),
 *   calls: { get: call("GET /prints/:print", { output: Print, errors: { 404: "not found" } }) },
 * });
 *
 * await prints.get({ print: "print-1" });
 * // { status: "ok", data } | { status: "not found" } | { status: "unavailable", because, again }
 * ```
 */
export function dial<T extends CallTree>(options: DialOptions<T>): Dial<T>;

export function dial({ url, calls, ...options }: RuntimeOptions): object {
  const base = parseUrl(url);

  return {
    ...createCallers(calls, base, createSender(options)),
    // Everything but `auth`: whoever reads this has no business with the secret.
    "~dial": {
      url: base,
      calls,
      limit: options.limit,
      timeout: options.timeout,
      tries: options.tries,
      keyHeader: options.keyHeader,
    },
  };
}
