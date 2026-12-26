/**
 * What a call does there. `GET`, `PUT` and `DELETE` may be tried again, because doing them twice changes nothing.
 *
 * @example
 * ```ts
 * const method: Method = "GET";
 * ```
 */
export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
