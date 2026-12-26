import type { Unavailable } from "src/types/Unavailable";

/** What became of a call: what they were asked for, or another answer. The caller gets the `answer`, whichever it is. */
export type Reply =
  | {
      type: "data";
      answer: { status: "ok"; data: unknown; headers?: unknown };
      /** Those of their response. Some name the next page there. */
      headers: Headers;
    }
  | { type: "other"; answer: { status: string; data?: unknown } | Unavailable };
