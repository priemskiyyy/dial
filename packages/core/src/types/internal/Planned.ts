import type { Trouble } from "src/types/internal/Trouble";

/** Trouble with one call of a story. The first call is 0. */
export type Planned = { at: number; trouble: Trouble };
