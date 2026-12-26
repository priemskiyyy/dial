import type { RuntimeApi } from "src/types/internal/RuntimeApi";

/** What a test tool takes, as the code sees it: one API, or several that each have a name. */
export type RuntimeTestable = RuntimeApi | { [name: string]: RuntimeApi };
