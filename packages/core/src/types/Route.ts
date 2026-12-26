import type { Method } from "src/types/Method";

/**
 * The method and the path of a call. A `:name` in the path becomes a field of its input. A colon right behind a letter or a digit is only a colon, as in `/messages:send`.
 *
 * @example
 * ```ts
 * const route: Route = "GET /prints/:print";
 * ```
 */
export type Route = `${Method} /${string}`;
