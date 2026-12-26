import type { Call } from "src/types/Call";
import type { CallTree } from "src/types/CallTree";
import type { SchemaInput } from "src/types/internal/SchemaInput";
import type { StandardSchema } from "src/types/StandardSchema";

/**
 * What a company sends beside a name, call by call. Only calls that describe such data are in here.
 *
 * Of a tree that nobody knows yet, TypeScript would look for these calls forever. That is so while it finds out which API it was given.
 */
export type Samples<T extends CallTree> = CallTree extends T
  ? object
  : {
      [
        Name in keyof T as keyof SamplesOf<T[Name]> extends never ? never : Name
      ]?: SamplesOf<T[Name]> | undefined;
    };

type SamplesOf<One> = One extends Call
  ? {
      [
        Status in keyof One["errors"] as WithData<Status, One["errors"][Status]>
      ]?: DataBeside<One["errors"][Status]>;
    }
  : One extends CallTree
    ? Samples<One>
    : unknown;

/** Under its name, or under its status where one name has data of two kinds. */
type WithData<Status, One> = One extends { name: infer Name extends string }
  ? Name | Extract<Status, number>
  : never;

type DataBeside<One> = One extends { data: infer Data extends StandardSchema }
  ? SchemaInput<Data>
  : never;
