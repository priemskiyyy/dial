/**
 * How long, as a number and a unit.
 *
 * @example
 * ```ts
 * const timeout: Duration = "10s";
 * ```
 */
export type Duration = `${number}${"ms" | "s" | "m" | "h" | "d"}`;
