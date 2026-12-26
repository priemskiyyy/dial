import type { Named } from "src/types/internal/Named";
import type { Unavailable } from "src/types/Unavailable";

/** What can go wrong with one call. */
export type Trouble =
  /** They did nothing. */
  | { type: "fails"; because: Unavailable["because"] }
  /** They did it, and nobody hears of it. */
  | { type: "is lost"; because: Unavailable["because"] }
  /** They did it, nobody heard of it, and the second try finds nothing any more. */
  | ({ type: "is gone" } & Named)
  | ({ type: "is answered" } & Named);
