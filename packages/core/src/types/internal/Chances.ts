import type { Unavailable } from "src/types/Unavailable";

/** How likely each trouble is, from 0 to 1. */
export type Chances = { [Because in Unavailable["because"]]: number };
