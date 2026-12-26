import { DialError } from "@priemskiyyy/dial";
import { fake } from "@priemskiyyy/dial/testing";
import { Cause, Effect, Exit, Schedule } from "effect";
import { forEffect } from "src/index";
import { cleanMemory } from "src/utils/cleanMemory.fixture";
import { findLeftovers } from "src/utils/findLeftovers.fixture";
import { openPrints } from "src/utils/prints.fixture";
import { expect, test } from "vitest";

const prints = openPrints();

/** What ended an effect without an answer: its defects, or that it was interrupted. */
const getEnd = <A, E>(exit: Exit.Exit<A, E>) => {
  if (Exit.isSuccess(exit)) {
    return { defects: [], isInterrupted: false };
  }

  const died = exit.cause.reasons.filter(Cause.isDieReason);

  return {
    defects: died.map(({ defect }) => defect),
    isInterrupted: Cause.hasInterrupts(exit.cause),
  };
};

test("the data is the value, and the rest are errors with a tag", async () => {
  const { api } = fake(prints, {
    prints: {
      get: ({ print }) => {
        if (print === "none") {
          return { status: "not found" };
        }

        if (print === "later") {
          return {
            status: "unavailable",
            because: "offline",
            again: { in: "1m" },
          };
        }

        return { id: print };
      },
    },
  });

  const run = (print: string) =>
    Effect.runPromise(
      forEffect(api)
        .prints.get({ print })
        .pipe(
          Effect.map(({ id }) => id),
          Effect.catchTags({
            "not found": () => Effect.succeed("nobody"),
            unavailable: ({ again }) => Effect.succeed(again.in),
          }),
        ),
    );

  expect([await run("1"), await run("none"), await run("later")]).toEqual([
    "1",
    "nobody",
    "1m",
  ]);
});

test("an error of a name with data has them too", async () => {
  const { api } = fake(prints, {
    prints: { order: () => ({ status: "no money", data: { missing: 3 } }) },
  });

  const told = await Effect.runPromise(
    forEffect(api)
      .prints.order({ text: "a" }, { key: "k" })
      .pipe(
        Effect.map(({ id }) => id),
        Effect.catchTags({
          "no money": ({ data }) => Effect.succeed(`${data.missing} short`),
          unavailable: ({ again }) => Effect.succeed(again.in),
        }),
      ),
  );

  expect(told).toBe("3 short");
});

test("the value has the headers beside its data, where a call describes them", async () => {
  const { api } = fake(prints, {
    prints: {
      upload: ({ print }) => ({
        status: "ok",
        data: null,
        headers: { location: `https://files.test/${print}` },
      }),
    },
  });

  const upload = forEffect(api).prints.upload({ print: "1" });

  expect(await Effect.runPromise(upload)).toEqual({
    data: null,
    headers: { location: "https://files.test/1" },
  });
});

test("an error has everything that the answer had, with a tag instead of a status", async () => {
  const { api } = fake(prints, {
    ping: () => ({
      status: "unavailable",
      because: "too busy",
      again: { in: "7s" },
    }),
  });

  expect(await Effect.runPromise(Effect.flip(forEffect(api).ping()))).toEqual({
    _tag: "unavailable",
    because: "too busy",
    again: { in: "7s" },
  });
});

test("nothing is sent before it runs, and every run sends it again with the same key", async () => {
  let count = 0;

  const { api, sent } = fake(prints, {
    prints: {
      order: () => {
        count += 1;

        if (count < 3) {
          return {
            status: "unavailable",
            because: "broken",
            again: { in: "1m" },
          };
        }

        return { id: "print-1" };
      },
    },
  });

  const order = forEffect(api).prints.order({ text: "x" }, { key: "job-1" });

  expect(sent).toEqual([]);
  expect(
    await Effect.runPromise(Effect.retry(order, Schedule.recurs(5))),
  ).toEqual({ id: "print-1" });
  expect(sent.map(({ key }) => key)).toEqual(["job-1", "job-1", "job-1"]);
});

test("what nobody can act on is a defect, and not an error", async () => {
  const refused = openPrints({
    fetch: async () => new Response(null, { status: 401 }),
  });

  const exit = await Effect.runPromiseExit(
    // `catch` sees errors only.
    forEffect(refused)
      .prints.get({ print: "1" })
      .pipe(Effect.catch(() => Effect.succeed("handled"))),
  );

  const { defects, isInterrupted } = getEnd(exit);

  expect(isInterrupted).toBe(false);
  expect(defects).toHaveLength(1);
  expect(defects[0]).toBeInstanceOf(DialError);
  expect(defects[0]).toMatchObject({ because: "refused" });
});

test("a signal that lives as long as the app remembers no effect", async () => {
  const { signal } = new AbortController();
  const { api } = fake(prints, { prints: { get: () => ({ id: "1" }) } });
  const get = forEffect(api).prints.get({ print: "1" }, { signal });

  await Effect.runPromise(get);
  await Effect.runPromise(get);

  expect(findLeftovers(signal)).toEqual([]);
});

test("nor does it when the memory was cleaned up while the effect ran", async () => {
  const { signal } = new AbortController();

  let answer = () => {};

  const answered = new Promise<{ id: string }>((resolve) => {
    answer = () => resolve({ id: "1" });
  });

  const { api } = fake(prints, { prints: { get: () => answered } });

  const get = forEffect(api).prints.get({ print: "1" }, { signal });

  // More than one, as the last one is held a little longer.
  const running = Promise.all([1, 2, 3].map(() => Effect.runPromise(get)));

  await cleanMemory();
  answer();
  await running;

  expect(findLeftovers(signal)).toEqual([]);
});

test("a mistake is a defect, also when its own signal is over", async () => {
  const { api } = fake(prints, { prints: { order: () => ({ id: "1" }) } });

  const exit = await Effect.runPromiseExit(
    forEffect(api).prints.order(
      { text: "Hi" },
      { key: "", signal: AbortSignal.abort() },
    ),
  );

  expect(getEnd(exit)).toEqual({
    defects: [expect.objectContaining({ because: "wrong input" })],
    isInterrupted: false,
  });
});

test("a signal of its own interrupts, also one that was over before", async () => {
  const { api, sent } = fake(prints, { ping: () => null });

  const over = await Effect.runPromiseExit(
    forEffect(api).ping({}, { signal: AbortSignal.abort() }),
  );

  expect(getEnd(over)).toEqual({ defects: [], isInterrupted: true });
  expect(sent).toEqual([]);

  const { signal } = new AbortController();

  expect(
    await Effect.runPromise(forEffect(api).ping({}, { signal })),
  ).toBeNull();
});
