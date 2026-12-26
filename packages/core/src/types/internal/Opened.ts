import type { CallTree } from "src/types/CallTree";
import type { Dial } from "src/types/Dial";

/** What a test tool gives for `OneOrSeveral`: the same calls, in the same shape, and nothing that somebody put beside them. */
export type Opened<T extends CallTree, Described> = [Described] extends [object]
  ? Dial<T>
  : { [Name in keyof T]: T[Name] extends CallTree ? Dial<T[Name]> : never };
