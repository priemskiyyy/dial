import { countProblems } from "src/utils/internal/testing/countProblems";
import { expect, test } from "vitest";

const RUNS = 200_000;

test("a run has each problem once, and the lowest one is named", () => {
  expect(
    countProblems([
      { message: "nobody ran" },
      { message: "paid twice", run: 7 },
      { message: "paid twice", run: 3 },
      { message: "no letter", run: 2 },
      { message: "paid twice", run: 3 },
      { message: "nobody ran" },
      { message: "too late" },
      { message: "too late", run: 9 },
    ]),
  ).toEqual([
    { message: "no letter", times: 1, run: 2 },
    { message: "paid twice", times: 2, run: 3 },
    { message: "too late", times: 2, run: 9 },
    { message: "nobody ran", times: 2 },
  ]);
});

test("a long run may have a problem in every run, the same one or one of its own", () => {
  const runs = Array.from({ length: RUNS }, (_, at) => at + 1);

  const same = runs.map((run) => ({ message: "paid twice", run }));
  const own = runs.map((run) => ({ message: `job-${run} was lost`, run }));

  expect(countProblems(same)).toEqual([
    { message: "paid twice", times: RUNS, run: 1 },
  ]);
  expect(countProblems(own)).toHaveLength(RUNS);
}, 5_000);
