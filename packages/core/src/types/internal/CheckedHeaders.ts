import type { Hint } from "src/types/Hint";
import type { SchemaInput } from "src/types/internal/SchemaInput";
import type { StandardSchema } from "src/types/StandardSchema";

/** Refuses headers that no response could ever have. */
export type CheckedHeaders<Head extends StandardSchema | undefined> =
  Head extends StandardSchema ? CheckedFields<SchemaInput<Head>> : unknown;

type CheckedFields<Fields> = unknown extends Fields
  ? unknown
  : true extends IsNoObject<Fields>
    ? Hint<"Headers are an object, such as z.object({ location: z.string() })">
    : [WrongNames<Fields>] extends [never]
      ? [WrongValues<Fields>] extends [never]
        ? unknown
        : Hint<`"${WrongValues<Fields>}" comes as a text. A schema that begins with z.string() makes anything else of it`>
      : Hint<`"${WrongNames<Fields>}" would never be there. The name of a header is in lower case here`>;

/** One of two shapes is enough. An object without a field, or of values that nobody can have, describes no header. */
type IsNoObject<Fields> = Fields extends unknown[]
  ? true
  : Fields extends object
    ? [Fields[keyof Fields]] extends [never]
      ? true
      : false
    : true;

/** Any text at all may be the right one. */
type WrongNames<Fields> = Fields extends unknown
  ? string extends keyof Fields
    ? never
    : Exclude<`${Exclude<keyof Fields, symbol>}`, Lowercase<string>>
  : never;

type WrongValues<Fields> = Fields extends unknown
  ? {
      [Name in keyof Fields]-?: IsText<Fields[Name]> extends true
        ? never
        : `${Exclude<Name, symbol>}`;
    }[keyof Fields]
  : never;

type IsText<Value> = unknown extends Value
  ? true
  : [Extract<Value, string>] extends [never]
    ? false
    : true;
