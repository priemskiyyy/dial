/**
 * Something that nobody can act on while the program runs. It wants a person, so it is thrown and not answered.
 *
 * | `because` | when |
 * | --- | --- |
 * | `refused` | 401 or 403: the secret is wrong |
 * | `changed` | they answered in another shape, or not in JSON |
 * | `wrong input` | before anything was sent |
 * | `unexpected` | a status that nobody named, a redirect, a next page at another company |
 *
 * @example
 * ```ts
 * if (error instanceof DialError && error.because === "refused") {
 *   alert("The secret of the printer has expired.");
 * }
 * ```
 */
export class DialError extends Error {
  override name = "DialError";

  because: "refused" | "changed" | "wrong input" | "unexpected";

  constructor(
    because: "refused" | "changed" | "wrong input" | "unexpected",
    message: string,
  ) {
    super(message);
    this.because = because;
  }
}
