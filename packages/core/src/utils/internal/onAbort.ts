/**
 * Listens to a signal until somebody calls what this gives back. A signal that is over already is heard at once.
 *
 * `addEventListener` would let go by itself with a `signal` of its own. But Node holds only a weak hand on that one, so a listener stays forever when the memory is cleaned up meanwhile.
 */
export const onAbort = (
  signal: AbortSignal | null | undefined,
  giveUp: () => void,
) => {
  if (signal?.aborted === true) {
    giveUp();
  }

  signal?.addEventListener("abort", giveUp, { once: true });

  return () => signal?.removeEventListener("abort", giveUp);
};
