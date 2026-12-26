/** One signal for both. `AbortSignal.any` would do the same, but leaves something behind in a signal that lives as long as the app. */
export const joinSignals = (signals: AbortSignal[]) => {
  const joined = new AbortController();

  // By hand, as Node forgets to let go of a listener with a `signal` of its own when the memory is cleaned up meanwhile.
  const leaving = signals.map((signal) => {
    const giveUp = () => joined.abort(signal.reason);

    if (signal.aborted) {
      giveUp();
    }

    signal.addEventListener("abort", giveUp);

    return () => signal.removeEventListener("abort", giveUp);
  });

  return {
    signal: joined.signal,
    leave: () => leaving.forEach((leave) => leave()),
  };
};
