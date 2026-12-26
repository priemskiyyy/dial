import { call, dial } from "@priemskiyyy/dial";
import { attack, stress } from "@priemskiyyy/dial/testing";
import { Effect } from "effect";
import { forEffect } from "src/index";
import { expect, test } from "vitest";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test",
  calls: {
    order: call("POST /prints", {
      output: z.object({ id: z.string() }),
      errors: { 402: "no money" },
      key: "required",
    }),
  },
});

type Prints = typeof prints;

const answers = () => ({ order: () => ({ id: "print-1" }) });

/** Every ending that `attack` tells: what somebody heard, and how often it was done. */
const collect = async (act: (api: Prints) => Promise<object>) => {
  const endings = new Set<string>();

  const { stories } = await attack(prints, {
    answers,
    act,
    check: ({ result, done }) => {
      endings.add(JSON.stringify({ ...result, done: done.length }));
    },
  });

  return { stories, endings };
};

test("an effect tells everything that the call tells, whatever goes wrong", async () => {
  const plain = await collect((api) => api.order({}, { key: "job-1" }));

  const effects = await collect((api) =>
    Effect.runPromise(
      forEffect(api)
        .order({}, { key: "job-1" })
        .pipe(
          Effect.match({
            onSuccess: (data) => ({ status: "ok", data }),
            onFailure: ({ _tag, ...rest }) => ({ status: _tag, ...rest }),
          }),
        ),
    ),
  );

  expect(plain.stories).toBeGreaterThan(5);
  expect(effects).toEqual(plain);
});

test("a retry keeps the key that it was given, and orders twice when it makes a new one", async () => {
  let keys = 0;

  const order = (api: Prints) =>
    Effect.suspend(() => {
      keys += 1;

      return forEffect(api).order({}, { key: `key-${keys}` });
    });

  const check = ({ done }: { done: unknown[] }) => {
    expect(done.length).toBeLessThan(2);
  };

  await attack(prints, {
    answers,
    act: (api) =>
      Effect.runPromise(
        forEffect(api)
          .order({}, { key: "job-1" })
          .pipe(Effect.retry({ times: 2 }), Effect.ignore),
      ),
    check,
  });

  await expect(
    attack(prints, {
      answers,
      act: (api) =>
        Effect.runPromise(
          order(api).pipe(Effect.retry({ times: 2 }), Effect.ignore),
        ),
      check,
    }),
  ).rejects.toThrow("but the answer is lost");
});

test("many effects at once, each with its own key, order each thing once", async () => {
  const report = await stress(prints, {
    answers,
    troubles: { offline: 0.4, broken: 0, "too busy": 0, "too slow": 0 },
    times: 50,
    atOnce: 50,
    act: (api, run) =>
      Effect.runPromise(
        forEffect(api)
          .order({}, { key: `job-${run}` })
          .pipe(Effect.retry({ times: 10 })),
      ),
  }).run();

  expect(report).toMatchObject({ problems: [], done: 50 });
}, 30_000);
