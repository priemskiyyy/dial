import type { ErrorNames } from "src/types/ErrorNames";
import type { Hint } from "src/types/Hint";

/** Refuses names that would leave a gap in the answers of a call. */
export type CheckedErrors<Errors extends ErrorNames> =
  IsWrittenOut<Errors> extends false
    ? Hint<'Write the errors out right here, or put "as const" behind them, or nobody knows which names there are'>
    : Exclude<keyof Errors, number | `${number}`> extends never
      ? CheckedNames<Errors>
      : Hint<"A status is a number, such as 404">;

type CheckedNames<Errors extends ErrorNames> =
  Extract<NameOf<Errors[keyof Errors]>, "ok" | "unavailable"> extends never
    ? CheckedParts<PartsOf<Errors[keyof Errors]>>
    : Hint<'"ok" and "unavailable" are answers of every call already. Choose another name'>;

type CheckedParts<Others> = [Others] extends [never]
  ? unknown
  : Hint<`Beside a name there is only "data". Nobody reads "${Extract<Others, string>}"`>;

type PartsOf<One> = One extends string
  ? never
  : Exclude<keyof One, "name" | "data">;

type IsWrittenOut<Errors extends ErrorNames> = number extends keyof Errors
  ? false
  : string extends NameOf<Errors[keyof Errors]>
    ? false
    : true;

type NameOf<One> = One extends { name: infer Name } ? Name : One;
