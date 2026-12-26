import type { Unavailable } from "src/types/Unavailable";

/**
 * Puts a secret into the headers. It runs for every try, so it may fetch a fresh one. When whoever has the fresh ones is away, give back their `unavailable`, and the call answers it. This try was not sent then, but an earlier one may have been.
 *
 * @example
 * ```ts
 * const auth: Authenticate = (headers) => headers.set("x-api-key", env.PRINTS_SECRET);
 * ```
 */
export type Authenticate = (
  headers: Headers,
) => Unavailable | void | Promise<Unavailable | void>;
