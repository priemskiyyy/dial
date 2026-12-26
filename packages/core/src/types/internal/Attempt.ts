import type { Reply } from "src/types/internal/Reply";
import type { Unavailable } from "src/types/Unavailable";

/** What became of one try. `asked` is how many seconds they want us to stay away, where they said so. */
export type Attempt =
  | { type: "answered"; reply: Reply }
  | {
      type: "failed";
      because: Unavailable["because"];
      asked: number | null;
    };
