import type { RuntimeCall } from "src/types/internal/RuntimeCall";

/** A `CallTree` as the code sees it. */
export type RuntimeTree = { [name: string]: RuntimeCall | RuntimeTree };
