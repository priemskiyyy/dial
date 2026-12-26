import type { CallTree, Dial } from "@priemskiyyy/dial";
import type { Effects } from "src/types/Effects";
import { createEffects } from "src/utils/internal/createEffects";

/**
 * The same calls as effects: the data is the value, and every other answer an error with a tag.
 *
 * What nobody can act on, a `DialError`, is a defect. Interrupting the fiber stops the request.
 *
 * @example
 * ```ts
 * const printer = forEffect(prints);
 *
 * const print = yield* printer.prints.get({ print: "print-1" });
 * // fails with { _tag: "not found" } | { _tag: "unavailable", because, again }
 * ```
 */
export function forEffect<T extends CallTree>(api: Dial<T>): Effects<T>;

export function forEffect({
  // How the API was described. Everything else in it is a call or a group.
  "~dial": _described,
  ...callers
}: {
  "~dial": object;
}) {
  return createEffects(callers);
}
