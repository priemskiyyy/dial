import type { Fields } from "src/types/internal/Fields";

/** An object with names in it, and not a list. */
export const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
