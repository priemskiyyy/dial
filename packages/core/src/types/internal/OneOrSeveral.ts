import type { CallTree } from "src/types/CallTree";
import type { DescribedApi } from "src/types/internal/DescribedApi";

/** What a test tool takes: one API with these calls, or several, where each group of calls is the API of that name. Only one API has a description of its own, and `Described` tells the two apart. */
export type OneOrSeveral<T extends CallTree, Described> =
  | (DescribedApi<T> & { "~dial": Described })
  | { [Name in keyof T]: { "~dial": { url: string; calls: T[Name] } } };
