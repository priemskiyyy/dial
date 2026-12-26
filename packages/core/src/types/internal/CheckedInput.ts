import type { Hint } from "src/types/Hint";
import type { KnownNames } from "src/types/internal/KnownNames";
import type { PathNames } from "src/types/internal/PathNames";
import type { SchemaInput } from "src/types/internal/SchemaInput";
import type { Route } from "src/types/Route";
import type { SchemaOutput } from "src/types/SchemaOutput";
import type { StandardSchema } from "src/types/StandardSchema";

type Word = string | number | bigint | boolean;

/** A list, also a frozen one. A parcel has a length as well, and bytes look like a list of numbers, but neither has a `concat`. */
type List<One = unknown> = ArrayLike<One> & { concat: unknown };

/** What has one obvious spelling in an address or a form. */
type Sayable = Word | List<Word> | undefined;

/** Refuses an input that could never arrive as it was meant. */
export type CheckedInput<
  R extends Route,
  Input extends StandardSchema | undefined,
  Body extends "form" | undefined,
> = Input extends StandardSchema
  ? unknown extends SchemaInput<Input>
    ? Hint<"This schema does not say what it takes. A z.ZodType<Order> does with z.ZodType<Order, Order>">
    : IsObject<SchemaInput<Input>> extends true
      ? CheckedFields<R, SchemaInput<Input>, SchemaOutput<Input>, Body>
      : Hint<"The names in the path and the fields of input are one object, so input has to be an object">
  : unknown;

/** Also a frozen one. */
type SetOrMap = { has: (key: never) => boolean; size: number };

/** What `JSON.stringify` cannot write, or turns into `{}` without a word. */
type Unwritable = bigint | SetOrMap | ArrayBuffer | ArrayBufferView | Blob;

type IsObject<Given> = Given extends
  List | Iterable<unknown> | Unwritable | Date
  ? false
  : Given extends object
    ? true
    : false;

type CheckedFields<R extends Route, Given, Sent, Body> = [
  Extract<PathNames<R>, KnownNames<Given>>,
] extends [never]
  ? [PathNames<R>] extends [never]
    ? CheckedWords<R, Sent, Body>
    : TakesText<Given> extends true
      ? CheckedWords<R, Sent, Body>
      : Hint<`"${PathNames<R>}" stands in the path and is a text. This input takes any field, but no text`>
  : Hint<`"${Extract<PathNames<R>, KnownNames<Given>>}" stands in the path already. Take it out of input`>;

/** An address and a form are flat, and a body of JSON is not. */
type CheckedWords<R extends Route, Sent, Body> = [
  Extract<Body, "form">,
] extends [never]
  ? // Also one route of two, or that one always throws.
    [Extract<R, `GET ${string}`>] extends [never]
    ? Written<Sent>
    : FlatWords<Sent, "the address of a GET">
  : FlatWords<Sent, "a form">;

type FlatWords<Sent, Place extends string> =
  IsObject<Sent> extends true
    ? [UnsayableNames<Sent>] extends [never]
      ? unknown
      : Hint<`"${UnsayableNames<Sent>}" cannot stand in ${Place}. Only text, numbers, booleans and lists of them can`>
    : Hint<`This schema does not always give an object, and only fields can stand in ${Place}`>;

/** Looks at the first level only, as deep types cost everybody time. What is deeper is refused when it is sent. */
type Written<Sent> = unknown extends Sent
  ? unknown
  : [Extract<Sent, Unwritable>] extends [never]
    ? [UnwritableNames<Sent>] extends [never]
      ? unknown
      : Hint<`"${UnwritableNames<Sent>}" would be lost in JSON. Let the schema make a text, a number or a list of it`>
    : Hint<"What this schema gives would be lost in JSON. Let it make an object or a list">;

/** The whole body may be a list, and that has fields of its own. */
type UnwritableNames<Fields> = Fields extends List
  ? never
  : Fields extends object
    ? {
        [Name in keyof Fields]-?: unknown extends Fields[Name]
          ? never
          : [Extract<Fields[Name], Unwritable>] extends [never]
            ? never
            : `${Exclude<Name, symbol>}`;
      }[keyof Fields]
    : never;

/** Whether the names of the path can stand beside the fields. Only `{ [name: string]: ... }` can be in their way. */
type TakesText<Fields> = Fields extends unknown
  ? string extends keyof Fields
    ? [Fields[keyof Fields]] extends [never]
      ? true
      : string extends Fields[keyof Fields]
        ? true
        : false
    : true
  : never;

type UnsayableNames<Fields> = Fields extends unknown
  ? {
      [Name in keyof Fields]-?: Fields[Name] extends Sayable
        ? never
        : `${Exclude<Name, symbol>}`;
    }[keyof Fields]
  : never;
