import type { Reply } from "src/types/internal/Reply";

/** What a company of a test said to one call. */
export type Told = {
  /** What Dial makes of it. */
  reply: Reply;
  /** The data as they stand on the wire, before the schema reads them. */
  raw: unknown;
  /** What their response says beside it. Of whoever is unavailable, there is none. */
  init: { status?: number };
};
