import type { Call } from "src/types/Call";
import type { CallInput } from "src/types/CallInput";
import type { KnownNames } from "src/types/internal/KnownNames";
import type { NamedAnswer } from "src/types/internal/NamedAnswer";
import type { SchemaInput } from "src/types/internal/SchemaInput";
import type { StandardSchema } from "src/types/StandardSchema";
import type { FakeRequest } from "src/types/testing/FakeRequest";
import type { Unavailable } from "src/types/Unavailable";

/**
 * What a fake says to one call: the data as the company would send it, or any other answer that this call has.
 *
 * Data with a `status` of its own has to be written as `{ status: "ok", data }`, or nobody could tell it from an answer. That is also the place for `headers`, which a list may look into for its next page. Where the call describes them, they have to be there.
 *
 * @example
 * ```ts
 * const answer: FakeAnswer<typeof getPrint> = ({ print }) => print === "print-1" ? card : { status: "not found" };
 * ```
 */
export type FakeAnswer<C extends Call> = (
  input: CallInput<C>,
  request: FakeRequest<C>,
) => Said<C> | Promise<Said<C>>;

type Said<C extends Call> =
  | SaidGood<C["output"], C["headers"]>
  | NamedAnswer<C["errors"], "input">
  | Unavailable;

type SaidHeaders = { [name: string]: string | undefined };

/** Where a call describes headers, data alone are not everything that it answers. */
type SaidGood<
  Output extends StandardSchema,
  Head extends StandardSchema | undefined,
> = Head extends StandardSchema
  ? {
      status: "ok";
      data: SchemaInput<Output>;
      headers: SaidHeaders & TextsOf<SchemaInput<Head>>;
    }
  : | WithoutStatus<SchemaInput<Output>>
    | {
        status: "ok";
        data: SchemaInput<Output>;
        headers?: SaidHeaders | undefined;
      };

/** On the wire, each of them is a text. */
type TextsOf<Fields> = {
  [Name in keyof Fields]: unknown extends Fields[Name]
    ? string
    : Extract<Fields[Name], string | undefined>;
};

type WithoutStatus<Data> = Data extends unknown
  ? "status" extends KnownNames<Data>
    ? never
    : Data
  : never;
