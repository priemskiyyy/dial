import * as fc from "fast-check";
import { createLimiter } from "src/utils/internal/createLimiter";
import { createPause } from "src/utils/internal/createPause";
import { sleepOnTimer } from "src/utils/internal/sleepOnTimer";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const WINDOW = 1_000;

type Caller = { comes: number; leaves: number | null };

// Nobody leaves in the moment of a start, as nobody could say what comes first.
const caller = fc.record({
  after: fc.nat({ max: 60 }).map((tens) => tens * 10),
  stays: fc.option(fc.nat({ max: 400 }).map((tens) => tens * 10 + 5)),
});

const arrange = (given: { after: number; stays: number | null }[]) => {
  const callers: Caller[] = [];

  for (const { after, stays } of given) {
    const comes = (callers.at(-1)?.comes ?? 0) + after;

    callers.push({ comes, leaves: stays === null ? null : comes + stays });
  }

  return callers;
};

/** One after the other: as early as the window allows, and not before anybody who came earlier and stayed. */
const foretell = (callers: Caller[], times: number) => {
  const starts: number[] = [];

  return callers.map(({ comes, leaves }) => {
    const first = starts.at(-times);

    const start = Math.max(
      comes,
      starts.at(-1) ?? 0,
      first === undefined ? 0 : first + WINDOW,
    );

    if (leaves !== null && leaves < start) {
      return null;
    }

    starts.push(start);

    return start;
  });
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("whoever comes and whoever leaves, each one starts as early as the limit allows", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 4 }),
      fc.array(caller, { minLength: 1, maxLength: 12 }).map(arrange),
      async (times, callers) => {
        const takeTurn = createLimiter(
          { times, per: "1s" },
          createPause(sleepOnTimer),
        );

        const from = performance.now();

        const all = callers.map(async ({ comes, leaves }) => {
          await sleepOnTimer(comes);

          const stop = new AbortController();

          if (leaves !== null) {
            setTimeout(() => stop.abort(), leaves - comes);
          }

          try {
            await takeTurn(stop.signal);
          } catch {
            return null;
          }

          return performance.now() - from;
        });

        await vi.runAllTimersAsync();

        expect(await Promise.all(all)).toEqual(foretell(callers, times));
      },
    ),
    { numRuns: 300 },
  );
});
