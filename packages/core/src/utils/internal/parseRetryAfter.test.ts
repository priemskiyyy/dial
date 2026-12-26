import { parseRetryAfter } from "src/utils/internal/parseRetryAfter";
import { expect, test } from "vitest";

const now = Date.UTC(2026, 0, 1, 12, 0, 0);

test.each([
  ["they did not say", null, null],
  ["seconds", "120", 120],
  ["a part of a second is rounded up", "120.5", 121],
  ["now is one second, or a loop would not wait at all", "0", 1],
  ["a date", "Thu, 01 Jan 2026 12:01:30 GMT", 90],
  ["a date is rounded up", "2026-01-01T12:00:01.001Z", 2],
  ["a date that is over", "Thu, 01 Jan 2026 11:00:00 GMT", 1],
  ["nonsense", "soon", null],
  ["nonsense with a number, which `Date` takes for a month", "about 5", null],
  ["twice, which comes as a list", "7, 7", 7],
  ["twice, and not the same", "3, 30.5,4", 31],
  ["an old way to write a date", "Thursday, 01-Jan-26 12:01:30 GMT", 90],
  ["nothing", "", null],
  ["longer than any timer", "9".repeat(400), 2_147_483],
])("%s", (_name, value, seconds) => {
  expect(parseRetryAfter(value, now)).toBe(seconds);
});
