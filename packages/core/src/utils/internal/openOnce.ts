/**
 * The body of a write that must not arrive twice.
 *
 * `fetch` sends a text again by itself: after a 421, and in Deno also when a line that it used before is cut. A stream is gone once it was sent. It does not know its length, so the headers say it.
 */
export const openOnce = (text: string, headers: Headers) => {
  const blob = new Blob([text]);

  headers.set("content-length", `${blob.size}`);

  return { body: blob.stream(), duplex: "half" };
};
