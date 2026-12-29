import { catchError } from "src/utils/catchError.fixture";
import { cleanMemory } from "src/utils/cleanMemory.fixture";
import { createLimiter } from "src/utils/internal/createLimiter";
import { createPause } from "src/utils/internal/createPause";
import { sleepOnTimer } from "src/utils/internal/sleepOnTimer";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const open = (times: number) => {
  const takeTurn = createLimiter(
    { times, per: "1s" },
    createPause(sleepOnTimer),
  );

  const from = performance.now();
  const starts: [name: string, at: number][] = [];

  const start = async (name: string, signal?: AbortSignal) => {
    await takeTurn(signal);
    starts.push([name, performance.now() - from]);
  };

  return { start, starts };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("so many in every window, in the order they came", async () => {
  const { start, starts } = open(2);
  const all = ["a", "b", "c", "d", "e"].map((name) => start(name));

  await vi.advanceTimersByTimeAsync(2_000);
  await Promise.all(all);

  expect(starts).toEqual([
    ["a", 0],
    ["b", 0],
    ["c", 1_000],
    ["d", 1_000],
    ["e", 2_000],
  ]);
});

test("the window moves, it does not begin anew", async () => {
  const { start, starts } = open(2);

  await start("a");
  await vi.advanceTimersByTimeAsync(900);
  await start("b");
  await vi.advanceTimersByTimeAsync(100);
  await start("c");

  const last = start("d");

  await vi.advanceTimersByTimeAsync(899);
  expect(starts).toHaveLength(3);
  await vi.advanceTimersByTimeAsync(1);
  await last;

  expect(starts).toEqual([
    ["a", 0],
    ["b", 900],
    ["c", 1_000],
    ["d", 1_900],
  ]);
});

test("nobody overtakes somebody who waits", async () => {
  const { start, starts } = open(1);
  const all = [start("a"), start("b"), start("c")];

  await vi.advanceTimersByTimeAsync(1_000);
  all.push(start("d"));
  await vi.advanceTimersByTimeAsync(2_000);
  await Promise.all(all);

  expect(starts.map(([name]) => name)).toEqual(["a", "b", "c", "d"]);
  expect(starts.at(-1)).toEqual(["d", 3_000]);
});

test("whoever gives up makes room", async () => {
  const { start, starts } = open(1);
  const stop = new AbortController();

  await start("a");

  const givenUp = start("b", stop.signal);

  stop.abort(new Error("enough"));
  await expect(givenUp).rejects.toThrow("enough");

  const next = start("c");

  await vi.advanceTimersByTimeAsync(1_000);
  await next;

  expect(starts).toEqual([
    ["a", 0],
    ["c", 1_000],
  ]);
});

test("many waits in a row are never longer than a timer can count", async () => {
  const day = 24 * 60 * 60 * 1_000;

  const takeTurn = createLimiter(
    { times: 1, per: "20d" },
    createPause(sleepOnTimer),
  );

  const from = performance.now();
  const days: number[] = [];

  const all = Array.from({ length: 4 }, async () => {
    await takeTurn(undefined);
    days.push((performance.now() - from) / day);
  });

  await vi.advanceTimersByTimeAsync(61 * day);
  await Promise.all(all);

  expect(days).toEqual([0, 20, 40, 60]);
});

test("whoever gave up is forgotten, while the first one still waits", async () => {
  vi.useRealTimers();

  const takeTurn = createLimiter(
    { times: 1, per: "1h" },
    createPause(sleepOnTimer),
  );

  const stop = new AbortController();

  await takeTurn(undefined);

  const patient = takeTurn(stop.signal);

  const comeAndLeave = async () => {
    const hurry = new AbortController();
    const turn = takeTurn(hurry.signal);

    hurry.abort(new Error("enough"));
    await catchError(turn);
  };

  const measure = async () => {
    await cleanMemory();

    return process.memoryUsage().heapUsed;
  };

  await Promise.all(Array.from({ length: 100 }, comeAndLeave));

  const before = await measure();

  await Promise.all(Array.from({ length: 10_000 }, comeAndLeave));

  // When each of them left something behind, it was 18 MB. What Node holds with a weak hand is only gone when the memory is cleaned once more, so the first look may see 5 MB that nobody holds.
  await expect
    .poll(async () => (await measure()) - before, { timeout: 3_000 })
    .toBeLessThan(4_000_000);

  stop.abort(new Error("enough"));
  await expect(patient).rejects.toThrow("enough");
});

test("a place that nobody used is free again, also for whoever waits already", async () => {
  const takeTurn = createLimiter(
    { times: 2, per: "1h" },
    createPause(sleepOnTimer),
  );

  await takeTurn(undefined);

  const giveBack = await takeTurn(undefined);
  const waiting = takeTurn(undefined);

  await vi.advanceTimersByTimeAsync(1_000);
  giveBack();
  // Twice is not two places.
  giveBack();
  await waiting;
  // The nap of the one who waited is over, and keeps no process alive.
  expect(vi.getTimerCount()).toBe(0);

  const stop = new AbortController();
  const next = takeTurn(stop.signal);

  await vi.advanceTimersByTimeAsync(3_598_000);
  expect(vi.getTimerCount()).toBe(1);
  stop.abort(new Error("enough"));
  await expect(next).rejects.toThrow("enough");
});

test("a sleep that breaks is not taken for a free place", async () => {
  const takeTurn = createLimiter(
    { times: 1, per: "1s" },
    createPause(async () => {
      throw new Error("no clock");
    }),
  );

  await takeTurn(undefined);
  await expect(takeTurn(undefined)).rejects.toThrow("no clock");
});

test("whoever gives up is heard at every moment", async () => {
  // How many turns it takes until the clock is set is nobody's business.
  for (let turns = 0; turns < 20; turns += 1) {
    const takeTurn = createLimiter(
      { times: 1, per: "1h" },
      createPause(sleepOnTimer),
    );

    await takeTurn(undefined);

    const over = new AbortController();
    const waiting = catchError(takeTurn(over.signal));

    for (let turn = 0; turn < turns; turn += 1) {
      await Promise.resolve();
    }

    over.abort();
    await vi.advanceTimersByTimeAsync(1);

    expect([turns, vi.getTimerCount()]).toEqual([turns, 0]);
    expect(await waiting).toMatchObject({ name: "AbortError" });
  }
});

test("a start that came late counts from when it was", async () => {
  let late = 300;

  // The process was busy, so the first timer rings later than it was told.
  const takeTurn = createLimiter(
    { times: 1, per: "1s" },
    createPause(async (milliseconds) => {
      const extra = late;

      late = 0;
      await sleepOnTimer(milliseconds + extra);
    }),
  );

  const from = performance.now();
  const starts: number[] = [];

  const all = Array.from({ length: 3 }, async () => {
    await takeTurn(undefined);
    starts.push(performance.now() - from);
  });

  await vi.advanceTimersByTimeAsync(2_300);
  await Promise.all(all);

  expect(starts).toEqual([0, 1_300, 2_300]);
});

test.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
  "%d times lets nobody through",
  (times) => {
    expect(() => open(times)).toThrow("lets nobody through");
  },
);
