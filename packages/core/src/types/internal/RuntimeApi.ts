import type { Dial } from "src/types/Dial";
import type { RuntimeTree } from "src/types/internal/RuntimeTree";

/** What `dial()` gave back, as the code sees it. */
export type RuntimeApi = {
  "~dial": Omit<Dial["~dial"], "calls"> & { calls: RuntimeTree };
};
