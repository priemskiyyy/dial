import type { StandardSchema } from "src/types/StandardSchema";
import type { Unavailable } from "src/types/Unavailable";

/** What a status means for a call, before anybody read the body. */
export type Verdict =
  /** It has `data` where somebody described them. */
  | { type: "named"; name: string; data?: StandardSchema }
  | { type: "good" }
  | { type: "redirect" }
  | { type: "refused" }
  | { type: "unavailable"; because: Unavailable["because"] }
  | { type: "unexpected" };
