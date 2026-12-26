import type { Answer, Call, CallArguments, CallTree } from "@priemskiyyy/dial";
import type { Effect } from "effect";
import type { DataOf } from "src/types/internal/DataOf";
import type { NamedFailure } from "src/types/internal/NamedFailure";
import type { UnavailableFailure } from "src/types/UnavailableFailure";

/**
 * The calls of an API as effects, in the same groups.
 *
 * @example
 * ```ts
 * const printer: Effects<typeof calls> = forEffect(prints);
 * ```
 */
export type Effects<T extends CallTree> = {
  [Name in keyof T]: T[Name] extends Call
    ? (...given: CallArguments<T[Name]>) => Effect.Effect<
        DataOf<T[Name]>,
        // `Failure`, written out so that a hover shows the errors and not the name of a type.
        NamedFailure<Answer<T[Name]>> | UnavailableFailure
      >
    : T[Name] extends CallTree
      ? Effects<T[Name]>
      : unknown;
};
