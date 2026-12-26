import { dial } from "src/index";
import type { Kind } from "src/laws/outcomes.fixture";
import { askTwice, calls, kinds } from "src/laws/outcomes.fixture";
import { playAllOutcomes } from "src/laws/playAllOutcomes.fixture";
import { attack, stress } from "src/testing";
import { expect, test } from "vitest";

const cases = kinds.flatMap((kind) => [
  { kind, tries: 1 },
  { kind, tries: 2 },
]);

const answer = () => ({ n: 1 });

const answers = () => ({
  read: answer,
  order: answer,
  save: answer,
  remove: answer,
  removeUnnamed: answer,
  orderOnce: answer,
  saveOnce: answer,
  removeOnce: answer,
});

const samples = {
  remove: { "not found": { n: 1 } },
  orderOnce: { "no money": { n: 1 } },
};

/** What `attack` tells of a job that asks twice at most. */
const collectTold = async (kind: Kind, tries: number) => {
  const outcomes = new Set<string>();

  await attack(dial({ url: "https://x.test", calls, tries }), {
    answers,
    samples,
    act: (api) => askTwice({ api, kind, run: "1" }),
    check: ({ result, done }) => {
      const isDone = kind !== "read" && done.length > 0;

      outcomes.add([...result, isDone ? "done" : "not done"].join(" / "));
    },
  });

  return outcomes;
};

test.each(cases)(
  "attack tells everything that can happen to $kind with $tries tries, and nothing that cannot",
  async ({ kind, tries }) => {
    const real = await playAllOutcomes(kind, tries);
    const told = await collectTold(kind, tries);

    // It knows no more than the description. A status without a name is not in there.
    const described = [...real].filter((one) => !one.includes("thrown"));

    expect(told).toEqual(new Set(described));
    expect(real.size - told.size > 0).toBe(kind === "removeUnnamed");
  },
);

test("what happens in a stress is something that attack tells", async () => {
  const told = new Map<Kind, Set<string>>();

  for (const kind of kinds) {
    told.set(kind, await collectTold(kind, 2));
  }

  const heard: { kind: Kind; run: string; result: string[] }[] = [];

  const report = await stress(
    dial({ url: "https://x.test", calls, tries: 2 }),
    {
      answers,
      troubles: { broken: 0.3, offline: 0.3, "too busy": 0, "too slow": 0 },
      client: { timeout: "5s" },
      times: 400,
      atOnce: 400,
      act: async (api, nth) => {
        const run = `${nth}`;
        const kind = kinds[nth % kinds.length] ?? "read";

        heard.push({ kind, run, result: await askTwice({ api, kind, run }) });
      },
      check: ({ done }) => {
        for (const { kind, run, result } of heard) {
          const isDone =
            kind !== "read" && done.some(({ input }) => input.run === run);

          const outcome = [...result, isDone ? "done" : "not done"].join(" / ");

          expect(told.get(kind)).toContain(outcome);
        }
      },
    },
  ).run();

  expect(report.problems).toEqual([]);
  expect(heard).toHaveLength(400);
}, 30_000);
