import { call, dial, pages } from "src/index";
import { stress } from "src/testing";
import type { FakeAnswers, Stress } from "src/testing";
import { cleanMemory } from "src/utils/cleanMemory.fixture";
import { sleepOnTimer } from "src/utils/internal/sleepOnTimer";
import { prints } from "src/utils/prints.fixture";
import { expect, test, vi } from "vitest";
import { z } from "zod";

type Calls = (typeof prints)["~dial"]["calls"];

const order = {
  quote: { text: "Less, but better." },
  address: { street: "Torstr. 1", city: "Berlin" },
};

const price = { amount: 1, currency: "EUR" };

const answers = (): FakeAnswers<Calls> => ({
  prints: {
    get: ({ print }) => {
      if (print === "print-2") {
        return { status: "not found" };
      }

      return { id: print, state: "SENT", price };
    },
    list: (_input, { page }) => ({
      prints: [],
      next: page === null ? "?page=2" : null,
    }),
    order: () => ({ id: "print-1", state: "PRINTING", price }),
  },
});

const calm = { broken: 0, "too busy": 0, "too slow": 0, offline: 0 };

// The fixture lets 100 through in a minute, and a stress is over sooner than that.
const client: Stress["client"] = { limit: undefined, timeout: "250ms" };

test("without trouble, every call arrives as it was made, and is answered as it was said", async () => {
  const report = await stress(prints, {
    answers,
    troubles: calm,
    client,
    times: 3,
    act: async (api, run) => {
      const got = await api.prints.get({ print: `print-${run}` });

      await api.prints.order(order, { key: `job-${run}` });

      for await (const page of api.prints.list.all({ state: "SENT" })) {
        expect(page.prints).toEqual([]);
      }

      return got.status;
    },
    check: ({ results, sent, done }) => {
      expect([...results].sort()).toEqual(["not found", "ok", "ok"]);
      expect(sent).toHaveLength(12);
      expect(done).toHaveLength(11);
      expect(sent).toContainEqual({
        call: "prints.order",
        input: order,
        key: "job-2",
      });
    },
  }).run();

  expect(report).toMatchObject({
    problems: [],
    answers: {
      "prints.get": { ok: 2, "not found": 1 },
      "prints.order": { ok: 3 },
      "prints.list": { ok: 6 },
    },
    calls: 12,
    requests: 12,
    done: 11,
    unheard: 0,
    times: 3,
    atOnce: 10,
    seed: "dial",
  });
  expect(report.waited.longest).toBeLessThanOrEqual(report.took);
  expect(report.waited.half).toBeLessThanOrEqual(report.waited.most);
});

test("forms, lists and pages in a header go over the same line", async () => {
  const calls = {
    refund: call("POST /refunds", {
      body: "form",
      input: z.object({ "expand[]": z.array(z.string()), text: z.string() }),
      output: z.null(),
      key: "required",
    }),
    list: pages(
      call("GET /refunds", {
        input: z.object({ state: z.array(z.string()).optional() }),
        output: z.number(),
      }),
      (_page, headers) => headers.get("x-next"),
    ),
  };

  const api = dial({ url: "https://x.test", calls });

  const report = await stress(api, {
    answers: () => ({
      refund: () => null,
      list: (_input, { page }) => ({
        status: "ok",
        data: page === null ? 1 : 2,
        headers: page === null ? { "x-next": "?page=2" } : {},
      }),
    }),
    troubles: calm,
    times: 2,
    act: async (one, run) => {
      const seen: number[] = [];

      await one.refund(
        { "expand[]": ["a", "ü&"], text: "x y" },
        { key: `job-${run}` },
      );

      for await (const page of one.list.all({ state: ["a", "b"] })) {
        seen.push(page);
      }

      return seen;
    },
    check: ({ results }) => {
      expect(results).toEqual([
        [1, 2],
        [1, 2],
      ]);
    },
  }).run();

  expect(report).toMatchObject({ problems: [], requests: 6 });
});

test("runs as many at once as you said, and never more", async () => {
  const seen: number[] = [];

  let now = 0;

  await stress(prints, {
    answers,
    times: 20,
    atOnce: 7,
    act: async () => {
      now += 1;
      seen.push(now);
      await new Promise((resolve) => {
        setTimeout(resolve, 5);
      });
      now -= 1;
    },
  }).run();

  expect(Math.max(...seen)).toBe(7);
  expect(seen).toHaveLength(20);
});

test("whatever goes wrong at once, one key is one print, and everybody who hears ok has one", async () => {
  const report = await stress(prints, {
    answers,
    troubles: { broken: 0.2, offline: 0.2, "too slow": 0.05, "too busy": 0 },
    client,
    times: 200,
    atOnce: 50,
    act: async (api, run) => {
      const key = `job-${run}`;

      for (let asked = 0; asked < 5; asked += 1) {
        const { status } = await api.prints.order(order, { key });

        if (status !== "unavailable") {
          return key;
        }
      }

      throw new Error("it never went through");
    },
    check: ({ results, sent, done }) => {
      expect(results).toHaveLength(200);
      expect(done).toHaveLength(200);
      expect(new Set(done.map(({ key }) => key)).size).toBe(200);
      expect(sent.length).toBeGreaterThan(250);
    },
  }).run();

  const { problems, answers: counts, calls, requests, unheard } = report;
  const { ok = 0, ...others } = counts["prints.order"] ?? {};
  const failed = Object.values(others).reduce((sum, one) => sum + one, 0);

  expect(problems).toEqual([]);
  expect(ok).toBe(200);
  expect(ok + failed).toBe(calls);
  expect(requests).toBeGreaterThan(calls);
  expect(unheard).toBeGreaterThan(0);
  expect(unheard).toBeLessThanOrEqual(failed);
}, 60_000);

test("a call that they did again, as its answer was lost, stands in `done` once", async () => {
  const output = z.null();

  const settings = dial({
    url: "https://settings.test",
    calls: {
      read: call("GET /settings/:run", { output }),
      save: call("PUT /settings/:run", { output }),
    },
  });

  const report = await stress(settings, {
    answers: () => ({ read: () => null, save: () => null }),
    troubles: { ...calm, offline: 0.5 },
    client,
    times: 50,
    atOnce: 50,
    act: async (api, run) => {
      await api.read({ run: `${run}` });
      await api.save({ run: `${run}` });
    },
    check: ({ sent, done }) => {
      const all = done.map(({ call: name, input }) => `${name} ${input.run}`);

      expect(all).toHaveLength(new Set(all).size);
      expect(sent.length).toBeGreaterThan(120);
    },
  }).run();

  expect(report.problems).toEqual([]);
});

test("finds the job that makes a new key for every try", async () => {
  let keys = 0;

  const { problems } = await stress(prints, {
    answers,
    troubles: { ...calm, offline: 0.5 },
    client: { ...client, tries: 1 },
    times: 20,
    act: async (api) => {
      for (;;) {
        keys += 1;

        const answer = await api.prints.order(order, { key: `try-${keys}` });

        if (answer.status !== "unavailable") {
          return;
        }
      }
    },
    check: ({ done }) => {
      if (done.length > 20) {
        throw new Error("ordered more than once");
      }
    },
  }).run();

  expect(problems).toEqual([{ message: "ordered more than once", times: 1 }]);
});

test("the same seed brings the same trouble, in whatever order it arrives", async () => {
  const plan = stress(prints, {
    answers,
    troubles: { ...calm, offline: 0.3, broken: 0.3 },
    client: { ...client, tries: 1 },
    times: 60,
    act: async (api, run) => api.prints.order(order, { key: `job-${run}` }),
  });

  const first = await plan.run();
  const second = await plan.run({ atOnce: 60 });
  const third = await plan.run({ seed: "another" });

  expect(second.answers).toEqual(first.answers);
  expect(third.answers).not.toEqual(first.answers);
  expect([second.atOnce, third.seed]).toEqual([60, "another"]);
});

test("the same seed also brings the same trouble to runs that ask the same", async () => {
  const plan = stress(prints, {
    answers,
    troubles: { ...calm, broken: 0.3 },
    client: { ...client, tries: 1 },
    times: 40,
    act: async (api, run) => {
      // At once, the last ones come first.
      await sleepOnTimer(20 - run / 2);

      const { status } = await api.prints.get({ print: "print-1" });

      return `${run} ${status}`;
    },
    check: ({ results }) => {
      throw new Error([...results].sort().join());
    },
  });

  const first = await plan.run({ atOnce: 1 });
  const second = await plan.run({ atOnce: 40 });

  expect(first.problems[0]?.message).toContain("unavailable");
  expect(second.problems).toEqual(first.problems);
});

test("the same seed also brings the same trouble to a job that makes its keys by chance", async () => {
  const plan = stress(prints, {
    answers,
    troubles: { ...calm, offline: 0.3 },
    client: { ...client, tries: 1 },
    times: 60,
    act: async (api) => {
      for (;;) {
        const { status } = await api.prints.order(order, {
          key: crypto.randomUUID(),
        });

        if (status !== "unavailable") {
          return;
        }
      }
    },
    check: ({ sent }) => {
      expect(sent.length).toBeGreaterThan(60);
    },
  });

  const first = await plan.run();
  const second = await plan.run({ atOnce: 60 });

  expect(first.problems).toEqual([]);
  expect(second.answers).toEqual(first.answers);
});

test("counts what your code throws, says which run had it first, and goes on", async () => {
  const { problems, times } = await stress(prints, {
    answers: () => ({}),
    troubles: calm,
    client: { ...client, tries: 1 },
    times: 4,
    act: async (api, run) => {
      if (run === 1) {
        await api.prints.get({ print: "1" });

        return;
      }

      // The last one comes first.
      await sleepOnTimer(40 - run * 10);

      throw new Error("nobody thought of that");
    },
    check: () => {
      throw new Error("nobody ran");
    },
  }).run();

  expect(problems).toEqual([
    { message: "Nobody said what prints.get answers.", times: 1, run: 1 },
    { message: "nobody thought of that", times: 3, run: 2 },
    { message: "nobody ran", times: 1 },
  ]);
  expect(times).toBe(4);
});

test("nobody asks for the secret, and nothing reaches the network", async () => {
  const auth = vi.fn();
  const asked = vi.spyOn(globalThis, "fetch");

  const api = dial({
    url: "https://api.prints.test/v1",
    auth,
    keyHeader: "X-Key",
    calls: {
      add: call("POST /x", {
        input: z.object({ text: z.string() }),
        output: z.object({ text: z.string() }),
        key: "required",
      }),
    },
  });

  const { problems, answers: counts } = await stress(api, {
    answers: () => ({ add: ({ text }) => ({ text }) }),
    troubles: calm,
    times: 1,
    act: async ({ add }) => {
      const key = 'job 1: "a"';
      const answer = await add({ text: "Grüße, 你好" }, { key });

      expect(answer).toEqual({ status: "ok", data: { text: "Grüße, 你好" } });
    },
  }).run();

  expect(problems).toEqual([]);
  expect(counts).toEqual({ add: { ok: 1 } });
  expect(auth).not.toHaveBeenCalled();
  expect(asked).not.toHaveBeenCalled();
});

test("a line of your own carries every request, and is closed at the end", async () => {
  const carried: string[] = [];
  const close = vi.fn(async () => {});

  const { problems } = await stress(prints, {
    answers,
    troubles: calm,
    client,
    times: 2,
    act: async (api, run) => api.prints.get({ print: `${run}` }),
  }).run({
    connect: async (respond) => ({
      fetch: (address, request) => {
        carried.push(address);

        return respond(new Request(address, request));
      },
      close,
    }),
  });

  expect(problems).toEqual([]);
  expect(carried).toEqual([
    "https://api.prints.test/v1/prints/1",
    "https://api.prints.test/v1/prints/2",
  ]);
  expect(close).toHaveBeenCalledTimes(1);
});

test("says so when the company itself is not there", async () => {
  const { answers: counts, problems } = await stress(prints, {
    answers: () => ({
      prints: {
        get: ({ print }) => ({
          status: "unavailable",
          because: print === "1" ? "too busy" : "broken",
          again: { in: "1h" },
        }),
      },
    }),
    troubles: calm,
    client,
    times: 2,
    act: async (api, run) => {
      const answer = await api.prints.get({ print: `${run}` });

      expect(answer).toMatchObject({ again: { in: "3600s" } });
    },
  }).run();

  expect(problems).toEqual([]);
  expect(counts).toEqual({ "prints.get": { broken: 1, "too busy": 1 } });
});

test("an answer that no JSON can carry is a mistake of the test, and it says so", async () => {
  const api = dial({
    url: "https://api.prints.test",
    calls: { get: call("GET /x", { output: z.object({ at: z.date() }) }) },
  });

  const { answers: counts, problems } = await stress(api, {
    // The types take a date here, but on its way it is a text, as there are no dates in JSON.
    answers: () => ({ get: () => ({ at: new Date(0) }) }),
    troubles: calm,
    client: { tries: 1 },
    times: 1,
    act: ({ get }) => get(),
  }).run();

  expect(counts).toEqual({ get: { "(thrown)": 1 } });
  expect(problems).toHaveLength(1);
  expect(problems[0]).toMatchObject({ times: 1, run: 1 });
  expect(problems[0]?.message).toMatch(
    /^The fake of get answers what the real one never could: at: /,
  );
});

test("whoever gave up is counted, though there is no answer", async () => {
  const { answers: counts, problems } = await stress(prints, {
    answers,
    troubles: { ...calm, "too slow": 1 },
    client,
    times: 2,
    act: async (api) => {
      const signal = AbortSignal.timeout(5);

      await api.prints.get({ print: "print-1" }, { signal });
    },
  }).run();

  expect(counts).toEqual({ "prints.get": { "(thrown)": 2 } });
  expect(problems).toHaveLength(1);
  expect(problems[0]).toMatchObject({ times: 2 });
});

test("two calls to one address at once each get their own answer", async () => {
  const api = dial({
    url: "https://api.prints.test",
    calls: {
      count: call("GET /prints", { output: z.object({ total: z.number() }) }),
      names: call("GET /prints", { output: z.object({ all: z.string() }) }),
    },
  });

  const { answers: counts, problems } = await stress(api, {
    answers: () => ({
      count: () => ({ total: 1 }),
      names: () => ({ all: "print-1" }),
    }),
    troubles: calm,
    times: 5,
    act: ({ count, names }) => Promise.all([count(), names()]),
  }).run();

  expect(problems).toEqual([]);
  expect(counts).toEqual({ count: { ok: 5 }, names: { ok: 5 } });
});

test("two calls to one address have troubles of their own", async () => {
  const api = dial({
    url: "https://api.prints.test",
    calls: {
      count: call("GET /prints/:run", { output: z.null() }),
      names: call("GET /prints/:run", { output: z.null() }),
    },
  });

  const seen = new Set<string>();

  await stress(api, {
    answers: () => ({ count: () => null, names: () => null }),
    troubles: { ...calm, broken: 0.5 },
    client: { tries: 1 },
    times: 60,
    act: async ({ count, names }, run) => {
      const first = await count({ run: `${run}` });
      const second = await names({ run: `${run}` });

      seen.add(`${first.status}, ${second.status}`);
    },
  }).run();

  expect([...seen].sort()).toEqual([
    "ok, ok",
    "ok, unavailable",
    "unavailable, ok",
    "unavailable, unavailable",
  ]);
});

test("whoever is too slow is given up in time, also when the memory was cleaned up", async () => {
  const running = stress(prints, {
    answers,
    troubles: { ...calm, "too slow": 1 },
    client: { ...client, tries: 1 },
    times: 1,
    act: (api) => api.prints.get({ print: "print-1" }),
  }).run();

  await cleanMemory();

  const { answers: counts } = await running;

  expect(counts).toEqual({ "prints.get": { "too slow": 1 } });
}, 2_000);

test("keeps to the limit of the API, unless you change it", async () => {
  const api = dial({
    url: "https://api.prints.test",
    limit: { times: 2, per: "300ms" },
    calls: { get: call("GET /x", { output: z.null() }) },
  });

  const plan = {
    answers: () => ({ get: () => null }),
    troubles: calm,
    times: 5,
    act: ({ get }: Pick<typeof api, "get">) => get(),
  };

  const slow = await stress(api, plan).run();
  const fast = await stress(api, { ...plan, client }).run();

  expect(slow.took).toBeGreaterThanOrEqual(595);
  expect(fast.took).toBeLessThan(300);
});

test.each([
  [{ times: 0 }, "nothing runs 0 times"],
  [{ atOnce: 1.5 }, "nothing runs 1.5 times"],
  [{ troubles: { broken: -0.1 } }, "chances from 0 to 1"],
  [{ troubles: { broken: 0.9, offline: 0.2 } }, "chances from 0 to 1"],
  [{ troubles: { broken: Number.NaN } }, "chances from 0 to 1"],
])("refuses %j", async (changes, problem) => {
  const plan = stress(prints, { answers, act: () => {}, ...changes });

  await expect(plan.run()).rejects.toThrow(problem);
});
