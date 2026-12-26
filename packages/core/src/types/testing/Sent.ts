import type { Call } from "src/types/Call";
import type { CallInput } from "src/types/CallInput";
import type { CallTree } from "src/types/CallTree";

/**
 * One call that a fake was asked for. Its `call` tells which `input` it had.
 *
 * @example
 * ```ts
 * const first: Sent = { call: "prints.get", input: { print: "print-1" }, key: undefined };
 * ```
 */
export type Sent<
  T extends CallTree = CallTree,
  Group extends string = "",
> = string extends keyof T
  ? {
      /** The name of the call with its groups, like `"prints.get"`. */
      call: string;
      input: unknown;
      key: string | undefined;
    }
  : {
      [Name in keyof T & string]: T[Name] extends Call
        ? {
            call: `${Group}${Name}`;
            input: CallInput<T[Name]>;
            key: "required" extends T[Name]["key"] ? string : undefined;
          }
        : T[Name] extends CallTree
          ? Sent<T[Name], `${Group}${Name}.`>
          : never;
    }[keyof T & string];
