/**
 * Finds the address of the next page in a page, or in the headers beside it, and says `null` on the last one. A fake has the headers that you give it.
 *
 * `address` is where this page came from, with its filter. It is yours to change, for a company that names only a place in the list.
 *
 * @example
 * ```ts
 * const next: NextPage<{ next: string | null }> = (page) => page.next;
 * ```
 */
export type NextPage<Page> = (
  page: Page,
  headers: Headers,
  address: URL,
) => string | null;
