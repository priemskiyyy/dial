import { decideWait } from "src/utils/internal/decideWait";
import { expect, test } from "vitest";

const decide = (
  count: number,
  asked: number | null,
  because: "broken" | "too busy" = "broken",
) => [0, 0.5, 1].map((chance) => decideWait({ count, because, asked, chance }));

test("200 ms, then 400 ms, each a little by chance", () => {
  expect(decide(1, null)).toEqual([150, 200, 250]);
  expect(decide(2, null)).toEqual([300, 400, 500]);
});

test("too busy is a second, when they do not say more", () => {
  expect(decide(1, null, "too busy")).toEqual([1_000, 1_125, 1_250]);
  expect(decide(1, 2, "too busy")).toEqual([2_000, 2_250, 2_500]);
});

test("many tries do not make a wait that nobody survives", () => {
  expect(decide(50, null)).toEqual([3_750, 5_000, 6_250]);
});

test("never earlier than they asked for, and spread as well", () => {
  expect(decide(1, 2)).toEqual([2_000, 2_250, 2_500]);
  expect(decide(3, 5)).toEqual([5_000, 5_625, 6_250]);
});

test("more than five seconds is not waited for", () => {
  expect(decide(1, 6)).toEqual([null, null, null]);
});
