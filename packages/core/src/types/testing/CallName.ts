import type { Call } from "src/types/Call";
import type { CallTree } from "src/types/CallTree";

/**
 * The names of the calls with their groups.
 *
 * @example
 * ```ts
 * const name: CallName<{ prints: { get: typeof get } }> = "prints.get";
 * ```
 */
export type CallName<
  T extends CallTree = CallTree,
  Group extends string = "",
> = string extends keyof T
  ? string
  : {
      [Name in keyof T & string]: T[Name] extends Call
        ? `${Group}${Name}`
        : T[Name] extends CallTree
          ? CallName<T[Name], `${Group}${Name}.`>
          : never;
    }[keyof T & string];
