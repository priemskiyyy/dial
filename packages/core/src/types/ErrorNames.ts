import type { StandardSchema } from "src/types/StandardSchema";

/**
 * The statuses you can act on, each with the name that you get for it. Where you need more than the name, an object describes the `data` that come with it.
 *
 * @example
 * ```ts
 * const errors: ErrorNames = {
 *   422: "wrong address",
 *   402: { name: "no money", data: z.object({ missing: z.number() }) },
 * };
 * ```
 */
export type ErrorNames = {
  [status: number]: string | { name: string; data: StandardSchema };
};
