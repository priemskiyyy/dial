import type { Fields } from "src/types/internal/Fields";
import type { RuntimeCall } from "src/types/internal/RuntimeCall";

/** One call whose input was checked. Everything in here may be sent. */
export type PreparedCall = {
  /** Where it stands in the tree. */
  path: string[];
  /** The same as one word. */
  name: string;
  /** With the company, for messages. */
  title: string;
  call: RuntimeCall;
  input: Fields;
  address: string;
  /** How the page before named this one, or `null` for the first. */
  page: string | null;
  body: string | undefined;
  key: string | undefined;
  signal: AbortSignal | undefined;
};
