import type { Answer, Call } from "@priemskiyyy/dial";
import type { NamedFailure } from "src/types/internal/NamedFailure";
import type { UnavailableFailure } from "src/types/UnavailableFailure";

/**
 * The errors of a call: each of its answers except `ok`, with a `_tag` in the place of its `status`. An error has the data that its name was described with.
 *
 * @example
 * ```ts
 * type Failed = Failure<typeof getPrint>;
 * // { _tag: "not found" } | { _tag: "unavailable"; because: ...; again: { in: Duration } }
 * ```
 */
export type Failure<C extends Call> =
  NamedFailure<Answer<C>> | UnavailableFailure;
