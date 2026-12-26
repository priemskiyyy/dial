import type { Unavailable } from "src/types/Unavailable";

/** Every reason why somebody is not there. A new one that is missing in here does not compile. */
export const REASONS = {
  offline: true,
  "too slow": true,
  "too busy": true,
  broken: true,
} satisfies { [Because in Unavailable["because"]]: true };
