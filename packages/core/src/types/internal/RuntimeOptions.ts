import type { DialOptions } from "src/types/DialOptions";
import type { RuntimeTree } from "src/types/internal/RuntimeTree";

/** The options of `dial()` as the code sees them. */
export type RuntimeOptions = Omit<DialOptions, "calls"> & {
  calls: RuntimeTree;
};
