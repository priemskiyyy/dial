import type { DialOptions } from "src/types/DialOptions";
import { untilGivenUp } from "src/utils/internal/untilGivenUp";

/** Waits, and stops waiting as soon as the caller gives up, also when `sleep` knows nothing of signals. */
export const createPause =
  (sleep: NonNullable<DialOptions["sleep"]>) =>
  async (milliseconds: number, signal: AbortSignal | undefined) => {
    signal?.throwIfAborted();
    await untilGivenUp(sleep(milliseconds, signal), signal);
  };
