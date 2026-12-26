import type { Call } from "src/types/Call";

/**
 * The calls of an API, in groups as deep as you like.
 *
 * @example
 * ```ts
 * const calls = { prints: { get: call("GET /prints/:print", { output: Print }) } } satisfies CallTree;
 * ```
 */
export type CallTree = { [name: string]: Call | CallTree };
