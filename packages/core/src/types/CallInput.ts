import type { Call } from "src/types/Call";
import type { Flat } from "src/types/internal/Flat";
import type { LostNames } from "src/types/internal/LostNames";
import type { PathNames } from "src/types/internal/PathNames";
import type { SchemaInput } from "src/types/internal/SchemaInput";
import type { StandardSchema } from "src/types/StandardSchema";

/**
 * What a caller passes: the names in the path and the fields of `input`, as one object.
 *
 * @example
 * ```ts
 * const cancel = call("POST /prints/:print/cancel", { input: z.object({ why: z.string() }), output: Print });
 *
 * type Given = CallInput<typeof cancel>; // { print: string; why: string }
 * ```
 */
export type CallInput<C extends Call> =
  Takes<C> extends (input: infer Input) => void ? Flat<Input> : never;

/** Of one of two calls, nobody knows which one it is. A function that is one of two takes only what fits both, so this asks TypeScript for that. */
type Takes<C extends Call> = C extends unknown
  ? (input: InputOf<C>) => void
  : never;

type InputOf<C extends Call> = {
  [Name in PathNames<C["route"]>]: string;
} & (C["input"] extends StandardSchema
  ? Fields<SchemaInput<C["input"]>>
  : unknown) &
  LostNames<C["route"]>;

/** An object without fields is `Record<string, never>` for some schemas, and would forbid the names of the path. */
type Fields<Input> = Input extends unknown
  ? string extends keyof Input
    ? [Input[keyof Input]] extends [never]
      ? Record<never, never>
      : Input
    : Input
  : never;
