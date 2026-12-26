import type { Call } from "src/types/Call";

/**
 * What a fake learns beside the input: the key, and for a call with pages which page is wanted.
 *
 * @example
 * ```ts
 * fake(prints, { prints: { list: (_input, { page }) => (page === null ? first : second) } });
 * ```
 */
export type FakeRequest<C extends Call = Call> = {
  key: "required" extends C["key"] ? string : undefined;
} & (undefined extends C["next"]
  ? unknown
  : {
      /** The address of the page as the page before it gave it, and `null` for the first one. */
      page: string | null;
    });
