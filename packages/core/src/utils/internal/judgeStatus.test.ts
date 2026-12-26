import type { RuntimeCall } from "src/types/internal/RuntimeCall";
import { judgeStatus } from "src/utils/internal/judgeStatus";
import { expect, test } from "vitest";

test.each([
  [200, { type: "good" }],
  [204, { type: "good" }],
  [299, { type: "good" }],
  [300, { type: "redirect" }],
  [304, { type: "redirect" }],
  [308, { type: "redirect" }],
  [400, { type: "unexpected" }],
  [401, { type: "refused" }],
  [402, { type: "unexpected" }],
  [403, { type: "refused" }],
  [408, { type: "unavailable", because: "too slow" }],
  [409, { type: "unexpected" }],
  [418, { type: "unexpected" }],
  [429, { type: "unavailable", because: "too busy" }],
  [500, { type: "unavailable", because: "broken" }],
  [599, { type: "unavailable", because: "broken" }],
])("%d without a name", (status, verdict) => {
  expect(
    judgeStatus(status, {
      call: { errors: { 404: "not found" }, key: "required" },
      canBeDone: false,
    }),
  ).toEqual(verdict);
});

test.each([202, 302, 401, 409, 429, 503])(
  "%d with a name of its own",
  (status) => {
    expect(
      judgeStatus(status, {
        call: { errors: { [status]: "mine" }, key: "required" },
        canBeDone: true,
      }),
    ).toEqual({
      type: "named",
      name: "mine",
    });
  },
);

test("409 says that the first try is still at work, where there can be one", () => {
  const keyed = { errors: {}, key: "required" } satisfies Pick<
    RuntimeCall,
    "errors" | "key"
  >;

  expect(judgeStatus(409, { call: keyed, canBeDone: true })).toEqual({
    type: "unavailable",
    because: "too slow",
  });
  expect(judgeStatus(410, { call: keyed, canBeDone: true })).toEqual({
    type: "unexpected",
  });
  expect(
    judgeStatus(409, { call: { errors: {}, key: undefined }, canBeDone: true }),
  ).toEqual({
    type: "unexpected",
  });
});
