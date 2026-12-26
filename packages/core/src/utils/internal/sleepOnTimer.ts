/** A timer that a signal clears, so that a call that was given up keeps no process alive. It is never over too early. */
export const sleepOnTimer = (milliseconds: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const until = performance.now() + milliseconds;

    let timer: ReturnType<typeof setTimeout>;

    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };

    // A timer knows whole milliseconds only, and may ring a moment too early.
    const look = () => {
      const left = until - performance.now();

      if (left <= 0) {
        done();

        return;
      }

      timer = setTimeout(look, Math.ceil(left));
    };

    signal?.addEventListener("abort", done);
    look();
  });
