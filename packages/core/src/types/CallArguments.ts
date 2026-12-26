import type { Call } from "src/types/Call";
import type { CallInput } from "src/types/CallInput";
import type { CallOptions } from "src/types/CallOptions";

/**
 * The arguments of a call. An input without a required field may be left out, a key may not.
 *
 * @example
 * ```ts
 * const get = (...given: CallArguments<typeof getPrint>) => prints.get(...given);
 * ```
 */
export type CallArguments<C extends Call> = Arguments<
  CallInput<C>,
  C["key"],
  Record<never, never> extends CallInput<C> ? "optional" : "required"
>;

type Arguments<
  Input,
  Key extends "required" | undefined,
  Need extends "required" | "optional",
> = Need extends "optional"
  ? "required" extends Key
    ? [input: OrNothing<Input> | undefined, options: CallOptions<Key>]
    : [input?: OrNothing<Input>, options?: CallOptions<Key>]
  : "required" extends Key
    ? [input: Input, options: CallOptions<Key>]
    : [input: Input, options?: CallOptions<Key>];

/** `{}` would take a number, and every name that somebody misspelled. */
type OrNothing<Input> = Input extends unknown
  ? [keyof Input] extends [never]
    ? { [name: string]: never }
    : Input
  : never;
