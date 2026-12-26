import { onAbort } from "src/utils/internal/onAbort";

/**
 * The signal of one try. It ends when the caller gives up, or when the try takes too long.
 *
 * `AbortSignal.any` would do the same, but leaves something behind in a signal that lives as long as the app.
 */
export const openTry = (
  milliseconds: number,
  caller: AbortSignal | undefined,
) => {
  caller?.throwIfAborted();

  const over = new AbortController();
  const leave = onAbort(caller, () => over.abort(caller?.reason));

  const timer = setTimeout(() => {
    over.abort(new DOMException("It took too long.", "TimeoutError"));
  }, milliseconds);

  return {
    signal: over.signal,
    close: () => {
      clearTimeout(timer);
      leave();
    },
  };
};
