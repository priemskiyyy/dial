import type { CallTree } from "src/types/CallTree";
import type { DialOptions } from "src/types/DialOptions";

/** How an API was described. A type of its own, so that a helper for any API can hand its own one on. */
export type DescribedApi<T extends CallTree> = {
  /** How it was described. `fake()` and other bindings read it, an application does not need it. */
  "~dial": { url: string; calls: T } & Pick<
    DialOptions,
    "keyHeader" | "limit" | "timeout" | "tries"
  >;
};
