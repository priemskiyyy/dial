import { onAbort } from "src/utils/internal/onAbort";

/** Waits for work that has begun, and stops waiting as soon as the caller gives up. Nobody else has to look after the work then, also when it fails later. */
export const untilGivenUp = async <T>(
  working: T | Promise<T>,
  signal: AbortSignal | null | undefined,
) => {
  await new Promise<void>((resolve) => {
    const leave = onAbort(signal, resolve);

    const done = () => {
      leave();
      resolve();
    };

    // A `sleep` or an `auth` that somebody wrote may give back nothing at all.
    Promise.resolve(working).then(done, done);
  });

  // Also when the work failed meanwhile, as what ends because the caller left may say so in words of its own.
  signal?.throwIfAborted();

  return working;
};
