import type { Unavailable } from "@priemskiyyy/dial";

/**
 * `Unavailable` with a `_tag` in the place of its `status`. It is exported because every effect that you export has it in its type.
 *
 * @example
 * ```ts
 * const later = ({ again }: UnavailableFailure) => Effect.succeed(again.in);
 * ```
 */
export type UnavailableFailure = {
  [
    Name in keyof Unavailable as Name extends "status" ? "_tag" : Name
  ]: Unavailable[Name];
};
