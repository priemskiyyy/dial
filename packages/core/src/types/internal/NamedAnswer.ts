import type { ErrorNames } from "src/types/ErrorNames";
import type { StandardSchema } from "src/types/StandardSchema";

/** One answer for each name that a call gave to a status, with its data where they are described. One of two calls has the names of both. A fake says the data as the company sends them, so it is on the side of the input. */
export type NamedAnswer<
  Errors extends ErrorNames,
  Side extends "input" | "output" = "output",
> = Errors extends unknown ? NamedOne<Errors[keyof Errors], Side> : never;

/** TypeScript would let the data of another name stand beside this one. */
type NamedAlone<Name extends string> = {
  input: { status: Name; data?: never; headers?: never };
  output: { status: Name };
};

type NamedOne<One, Side extends "input" | "output"> = One extends string
  ? NamedAlone<One>[Side]
  : One extends { name: infer Name; data: infer Data extends StandardSchema }
    ? {
        status: Name;
        data: NonNullable<Data["~standard"]["types"]>[Side];
      }
    : never;
