import type { Duration } from "src/types/Duration";
import { parseDuration } from "src/utils/internal/parseDuration";
import { expect, test } from "vitest";

test.each<[Duration, number]>([
  ["250ms", 250],
  ["1.5s", 1_500],
  ["1m", 60_000],
  ["2h", 7_200_000],
  ["24d", 2_073_600_000],
])("%s is %d milliseconds", (duration, milliseconds) => {
  expect(parseDuration(duration)).toBe(milliseconds);
});

// All of these compile, because a template type takes every number.
test.each<Duration>(["0s", "-1s", "1e3s", "25d", "0x10s", ".5s", " 1s"])(
  "%s is refused",
  (duration) => {
    expect(() => parseDuration(duration)).toThrow(
      `dial: "${duration}" is not a duration`,
    );
  },
);

test("a timer counts whole milliseconds", () => {
  expect(parseDuration("2.01s")).toBe(2_010);
  expect(parseDuration("16.1s")).toBe(16_100);
  expect(parseDuration("0.5ms")).toBe(1);
  expect(() => parseDuration("0.4ms")).toThrow("is not a duration");
});

test("a unit that JavaScript let through is refused", () => {
  // @ts-expect-error there are no weeks
  expect(() => parseDuration("1w")).toThrow("is not a duration");
  // @ts-expect-error there has to be a unit
  expect(() => parseDuration("1")).toThrow("is not a duration");
});
