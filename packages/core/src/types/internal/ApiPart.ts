import type { RuntimeApi } from "src/types/internal/RuntimeApi";

/** One of the APIs that a test tool was given. */
export type ApiPart = {
  /** The name that it has among several, and nothing when it is the only one. */
  group: string[];
  definition: RuntimeApi["~dial"];
};
