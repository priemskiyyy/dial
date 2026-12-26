import { sleepOnTimer } from "src/utils/internal/sleepOnTimer";
import { expect, test } from "vitest";

test("is never over too early, though the timer of the runtime may be", async () => {
  const early: number[] = [];

  const nap = async (milliseconds: number) => {
    const from = performance.now();

    await sleepOnTimer(milliseconds);

    const slept = performance.now() - from;

    if (slept < milliseconds) {
      early.push(slept - milliseconds);
    }
  };

  // Half a millisecond is what a timer cuts off, and it rings up to one more too early.
  for (let round = 0; round < 10; round += 1) {
    await Promise.all(
      Array.from({ length: 50 }, (_, index) => nap(5 + index / 10)),
    );
  }

  expect(early).toEqual([]);
});
