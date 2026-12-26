import type { DialOptions } from "src/types/DialOptions";
import { NAME } from "src/utils/constants/NAME";
import type { createPause } from "src/utils/internal/createPause";
import { onAbort } from "src/utils/internal/onAbort";
import { parseDuration } from "src/utils/internal/parseDuration";
import { untilGivenUp } from "src/utils/internal/untilGivenUp";

/**
 * Lets `times` calls start in every window of `per`, and makes the others wait in the order they came.
 *
 * Only the first in the line looks at the clock. So whoever gives up holds nobody up, and nobody waits longer at once than a timer can count.
 */
export const createLimiter = (
  { times, per }: NonNullable<DialOptions["limit"]>,
  pause: ReturnType<typeof createPause>,
) => {
  if (!Number.isInteger(times) || times < 1) {
    throw new Error(`${NAME}: a limit of ${times} times lets nobody through.`);
  }

  const window = parseDuration(per);

  // When the last ones started, the oldest first, as many as one window lets through.
  const starts = new Map<symbol, number>();

  // Who waits, in the order they came, and how to tell them that nobody is in front any more.
  const line = new Map<symbol, () => void>();

  const callFirst = () => {
    const [call] = line.values();

    call?.();
  };

  let wake = () => {};

  /** Waits until the first in the line may start, or until somebody gives a place back. */
  const nap = async (milliseconds: number, signal: AbortSignal | undefined) => {
    const over = new AbortController();

    wake = () => over.abort();

    const leave = onAbort(signal, wake);

    try {
      await pause(milliseconds, over.signal);
    } catch (error) {
      signal?.throwIfAborted();

      if (!over.signal.aborted) {
        throw error;
      }
    } finally {
      leave();
    }
  };

  /** Resolves when it is your turn, with a function that gives the place back in case you do not start. */
  return async (signal: AbortSignal | undefined) => {
    const place = Symbol("place");

    const called = new Promise<void>((resolve) => {
      line.set(place, resolve);
    });

    callFirst();

    try {
      await untilGivenUp(called, signal);

      const [oldest] = starts;

      if (starts.size === times && oldest !== undefined) {
        const [first, start] = oldest;
        const left = start + window - performance.now();

        if (left > 0) {
          await nap(left, signal);
        }

        // There is room already when somebody gave a place back.
        if (starts.size === times) {
          starts.delete(first);
        }
      }

      // Not when it should have been, as a timer may ring too late.
      starts.set(place, performance.now());
    } finally {
      line.delete(place);
      callFirst();
    }

    return () => {
      if (starts.delete(place)) {
        wake();
      }
    };
  };
};
