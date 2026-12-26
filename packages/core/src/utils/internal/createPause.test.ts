import { getEventListeners } from "node:events";
import { createPause } from "src/utils/internal/createPause";
import { sleepOnTimer } from "src/utils/internal/sleepOnTimer";
import { expect, test, vi } from "vitest";

const never = () => new Promise<void>(() => {});

test("waits as long as it is told, without a signal and with one", async () => {
  const sleep = vi.fn(async () => {});
  const pause = createPause(sleep);
  const { signal } = new AbortController();

  await pause(5, undefined);
  await pause(7, signal);

  expect(sleep.mock.calls).toEqual([
    [5, undefined],
    [7, signal],
  ]);
  expect(getEventListeners(signal, "abort")).toHaveLength(0);
});

test("giving up ends a wait that knows nothing of signals", async () => {
  const stop = new AbortController();
  const waiting = createPause(never)(5, stop.signal);

  stop.abort(new Error("enough"));

  await expect(waiting).rejects.toThrow("enough");
});

test("a sleep that ends with an error of its own when somebody leaves does not hide why", async () => {
  const stop = new AbortController();

  const sleep = (_milliseconds: number, signal?: AbortSignal) =>
    new Promise<void>((_resolve, reject) => {
      signal?.addEventListener("abort", () => reject(new Error("woken up")));
    });

  const waiting = createPause(sleep)(5, stop.signal);

  stop.abort(new Error("enough"));

  await expect(waiting).rejects.toThrow("enough");
});

test("whoever gave up already does not begin to wait", async () => {
  const sleep = vi.fn(never);

  await expect(
    createPause(sleep)(5, AbortSignal.abort(new Error("enough"))),
  ).rejects.toThrow("enough");
  expect(sleep).not.toHaveBeenCalled();
});

test("a sleep that breaks leaves nobody listening", async () => {
  const { signal } = new AbortController();

  const pause = createPause(async () => {
    throw new Error("no clock");
  });

  await expect(pause(5, signal)).rejects.toThrow("no clock");
  expect(getEventListeners(signal, "abort")).toHaveLength(0);
});

test("the timer waits, and a signal clears it", async () => {
  vi.useFakeTimers();

  try {
    const stop = new AbortController();
    const done = vi.fn();
    const first = sleepOnTimer(1_000).then(done);
    const second = sleepOnTimer(9_000, stop.signal);

    expect(vi.getTimerCount()).toBe(2);
    stop.abort();
    await second;
    expect(vi.getTimerCount()).toBe(1);
    expect(getEventListeners(stop.signal, "abort")).toHaveLength(0);

    vi.advanceTimersByTime(999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    await first;
    expect(done).toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});
