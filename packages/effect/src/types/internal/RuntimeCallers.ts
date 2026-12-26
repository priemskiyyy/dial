import type { RuntimeCaller } from "src/types/internal/RuntimeCaller";

/** The calls of an API as the code sees them. */
export type RuntimeCallers = { [name: string]: RuntimeCaller | RuntimeCallers };
