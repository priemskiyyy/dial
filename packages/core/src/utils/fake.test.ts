import { runInNewContext } from "node:vm";
import { call, dial, DialError, pages } from "src/index";
import { fake } from "src/testing";
import { collect } from "src/utils/collect.fixture";
import { createCompany } from "src/utils/company.fixture";
import { prints } from "src/utils/prints.fixture";
import { expect, test } from "vitest";
import { z } from "zod";

const ab = { one: "1", two: "2" };
const { api: real, asked } = createCompany([]);

test("a fake: only what the real one could say, and what nobody said throws", async () => {
  const { api, sent } = fake(real, {
    a: {
      get: () => ({ n: 7 }),
      pay: () => ({
        status: "unavailable",
        because: "offline",
        again: { in: "1m" },
      }),
    },
  });

  expect(await api.a.get(ab)).toEqual({ status: "ok", data: { n: 7 } });
  expect((await api.a.pay({ n: 1 }, { key: "k" })).status).toBe("unavailable");
  expect(sent.map(({ call: name, key }) => [name, key])).toEqual([
    ["a.get", undefined],
    ["a.pay", "k"],
  ]);
  await expect(api.a.add({ n: 1 })).rejects.toThrow("Nobody said");

  const wrong = fake(real, {
    a: {
      // @ts-expect-error a text is not a number
      get: () => ({ n: "7" }),
    },
  });

  await expect(wrong.api.a.get(ab)).rejects.toThrow("never could");
});

test("answers every kind of answer as it was given", async () => {
  const print = {
    id: "print-1",
    state: "SENT",
    price: { amount: 1, currency: "EUR" },
  };

  const { api } = fake(prints, {
    prints: {
      get: async ({ print: id }) => {
        if (id === "none") {
          return { status: "not found" };
        }

        if (id === "later") {
          return {
            status: "unavailable",
            because: "too busy",
            again: { in: "2.5m" },
          };
        }

        return {
          status: "ok",
          data: { ...print, id, state: "SENT" },
        };
      },
    },
  });

  expect(await api.prints.get({ print: "none" })).toEqual({
    status: "not found",
  });
  expect(await api.prints.get({ print: "later" })).toEqual({
    status: "unavailable",
    because: "too busy",
    again: { in: "2.5m" },
  });
  expect(await api.prints.get({ print: "7" })).toEqual({
    status: "ok",
    data: { ...print, id: "7" },
  });
});

test("writes down what was asked, also when nobody has an answer", async () => {
  const { api, sent } = fake(real, {});

  await expect(api.a.get(ab)).rejects.toThrow(
    "Nobody said what a.get answers.",
  );
  await expect(api.a.pay({ n: 1 }, { key: "job-1" })).rejects.toThrow();

  expect(sent).toEqual([
    { call: "a.get", input: ab, key: undefined },
    { call: "a.pay", input: { n: 1 }, key: "job-1" },
  ]);
});

test("writes down what was sent, and not what became of it later", async () => {
  const { api, sent } = fake(prints, {
    prints: { order: () => ({ status: "no money" }) },
  });

  const quote = { text: "" };
  const input = { quote, address: { street: "s", city: "c" } };
  const ordering = api.prints.order(input, { key: "job-1" });

  quote.text = "Too late.";
  input.address = { street: "s", city: "too late" };
  await ordering;

  const expected = { quote: { text: "" }, address: { street: "s", city: "c" } };

  expect(sent.map((one) => one.input)).toEqual([expected]);
});

test("a date is written down as it was, and what holds itself does as well", async () => {
  const booking = dial({
    url: "https://x.test",
    calls: {
      book: call("POST /a", {
        input: z.object({ at: z.date() }),
        output: z.null(),
      }),
    },
  });

  const { api, sent } = fake(booking, { book: () => null });
  const input: { at: Date; self?: unknown } = { at: new Date(0) };

  input.self = [input];

  const asking = api.book(input);

  input.at.setTime(1);
  await asking;

  const expected: { at: Date; self?: unknown } = { at: new Date(0) };

  expected.self = [expected];
  expect(sent[0]?.input).toEqual(expected);
});

test("what comes from another realm is written down as it was, too", async () => {
  const booking = dial({
    url: "https://x.test",
    calls: {
      book: call("POST /a", {
        input: z.object({ days: z.array(z.object({ at: z.unknown() })) }),
        output: z.null(),
      }),
    },
  });

  const { api, sent } = fake(booking, { book: () => null });

  const input: { days: { at: Date }[] } = { days: [] };

  runInNewContext("input.days = [{ at: new Date(0) }]", { input });

  await api.book(input);
  input.days[0]?.at.setTime(1);
  input.days.push({ at: new Date(2) });

  expect(sent[0]?.input).toEqual({ days: [{ at: new Date(0) }] });
});

test("a fake sees the getters of an input that has a class", async () => {
  const getting = dial({
    url: "https://x.test",
    calls: { get: call("GET /a/:print", { output: z.string() }) },
  });

  class Print {
    #id = "print-1";

    get print() {
      return this.#id;
    }

    toJSON() {
      return `the print ${this.#id}`;
    }
  }

  const { api, sent } = fake(getting, { get: ({ print }) => print });

  expect(await api.get(new Print())).toEqual({ status: "ok", data: "print-1" });
  expect(JSON.stringify(sent[0]?.input)).toBe('"the print print-1"');
});

test("the methods of an input tell what was sent, and not what became of it later", async () => {
  class Basket {
    n = 1;

    get twice() {
      return this.n * 2;
    }

    toJSON() {
      return { pens: this.n };
    }

    get broken() {
      throw new RangeError(`no ${this.n}`);
    }
  }

  const { api, sent } = fake(real, { a: { add: ({ n }) => ({ n }) } });
  const basket = new Basket();

  await api.a.add(basket);
  basket.n = 7;
  await api.a.add(basket);

  const [first = {}, second = {}] = sent.map(({ input }) => input);

  expect(JSON.stringify([first, second])).toBe('[{"pens":1},{"pens":7}]');
  expect(Reflect.get(first, "twice")).toBe(2);
  expect(Reflect.get(first, "constructor")).toBe(Basket);
  expect(second).toStrictEqual(basket);
  expect((): unknown => Reflect.get(first, "broken")).toThrow("no 1");
});

test("one order of a class that is filled again for each call is written down as it was", async () => {
  class Order {
    n = 0;
    tags: string[] = [];
  }

  const { api, sent } = fake(real, { a: { add: ({ n }) => ({ n }) } });
  const order = new Order();

  for (const n of [1, 2]) {
    order.n = n;
    order.tags.push(`${n}`);

    expect(await api.a.add(order)).toEqual({ status: "ok", data: { n } });
  }

  Object.freeze(order);
  await api.a.add(order);

  expect(sent.map(({ input }) => input)).toEqual([
    { n: 1, tags: ["1"] },
    { n: 2, tags: ["1", "2"] },
    { n: 2, tags: ["1", "2"] },
  ]);
});

test("refuses what the real one refuses, before anything is written down", async () => {
  const { api, sent } = fake(real, {
    a: { get: () => ({ n: 1 }), pay: () => ({ n: 1 }) },
  });

  const reason = new Error("the user left");

  await expect(api.a.get({ one: "..", two: "2" })).rejects.toThrow(DialError);
  await expect(api.a.pay({ n: 1 }, { key: "" })).rejects.toThrow(DialError);
  // @ts-expect-error a number is wanted
  await expect(api.a.pay({ n: "1" }, { key: "k" })).rejects.toThrow(DialError);
  await expect(
    api.a.get(ab, { signal: AbortSignal.abort(reason) }),
  ).rejects.toBe(reason);
  expect(sent).toEqual([]);
});

test("a fake company sends its data as the real one would, before the schema reads it", async () => {
  const shop = dial({
    url: "https://x.test",
    calls: {
      get: call("GET /orders/:order", {
        output: z.object({
          placed: z.iso.datetime().transform((text) => new Date(text)),
          note: z.string().default(""),
        }),
      }),
    },
  });

  const { api } = fake(shop, {
    get: () => ({ placed: "2026-01-01T00:00:00Z" }),
  });

  expect(await api.get({ order: "1" })).toEqual({
    status: "ok",
    data: { placed: new Date("2026-01-01T00:00:00Z"), note: "" },
  });
});

test("data with a status of its own is no answer", async () => {
  const jobs = dial({
    url: "https://x.test",
    calls: {
      get: call("GET /jobs/:job", {
        output: z.object({ status: z.string() }),
        errors: { 404: "not found" },
      }),
    },
  });

  const { api } = fake(jobs, {
    get: () => ({ status: "ok", data: { status: "not found" } }),
  });

  expect(await api.get({ job: "1" })).toEqual({
    status: "ok",
    data: { status: "not found" },
  });

  for (const said of [
    { id: "1", status: "open" },
    // Beside an id, these three are data as well.
    { id: "1", status: "not found" },
    { id: "1", status: "ok" },
    {
      id: "1",
      status: "unavailable",
      because: "offline",
      again: { in: "1m" },
    },
  ]) {
    const { api: wrong } = fake(jobs, {
      // @ts-expect-error nobody could tell them from an answer
      get: () => said,
    });

    await expect(wrong.get({ job: "1" })).rejects.toThrow(
      'Data with a status of its own is { status: "ok", data }',
    );
  }
});

test("a status that is undefined is none", async () => {
  const jobs = dial({
    url: "https://x.test",
    calls: {
      get: call("GET /jobs", {
        output: z.object({ id: z.string(), status: z.string().optional() }),
      }),
    },
  });

  const { api } = fake(jobs, {
    // @ts-expect-error it could be one
    get: () => ({ id: "1", status: undefined }),
  });

  expect(await api.get()).toEqual({ status: "ok", data: { id: "1" } });
});

test("goes through pages, and says which one is wanted", async () => {
  const wanted: (string | null)[] = [];

  const { api, sent } = fake(real, {
    a: {
      list: (_input, { page }) => {
        wanted.push(page);

        if (page === null) {
          return { n: 1, next: "?page=2" };
        }

        return { n: 2, next: null };
      },
    },
  });

  expect(await collect(api.a.list.all())).toMatchObject([{ n: 1 }, { n: 2 }]);
  expect(wanted).toEqual([null, "?page=2"]);
  expect(sent).toHaveLength(2);
});

test("a fake cannot say what the real one never says", async () => {
  const say = (answer: unknown) => {
    const { api } = fake(real, {
      a: {
        // @ts-expect-error every one of them is wrong
        get: () => answer,
      },
    });

    return api.a.get(ab);
  };

  const again = { in: "1m" };

  for (const answer of [
    null,
    undefined,
    { status: "ok" },
    { status: "ok", data: { n: "1" } },
    { status: "ok", data: { n: 1 }, headers: "link" },
    { status: "ok", data: { n: 1 }, headers: { link: 1 } },
    { status: "ok", data: { n: 1 }, headers: { "no name": "1" } },
    { status: "ok", data: { n: 1 }, headers: { link: "\n" + "ü\u0100" } },
    { status: "ok", data: { n: 1 }, headers: new Headers({ link: "1" }) },
    { status: "ok", data: { n: 1 }, header: { link: "1" } },
    { status: "gone" },
    { status: "unavailable" },
    { status: "unavailable", because: "a strike", again },
    { status: "unavailable", because: "offline" },
    { status: "unavailable", because: "offline", again: { in: 60 } },
    { status: "unavailable", because: "offline", again: { in: "soon" } },
  ]) {
    await expect(say(answer)).rejects.toThrow(
      "The fake of a.get answers what the real one never could",
    );
  }

  await expect(
    say({ status: "unavailable", because: "offline", again: { in: "1w" } }),
  ).rejects.toThrow("is not a duration");
});

test("a header of a fake that is undefined is left out", async () => {
  const seen: { [name: string]: string }[] = [];

  const lists = dial({
    url: "https://x.test",
    calls: {
      list: pages(call("GET /x", { output: z.null() }), (_page, headers) => {
        seen.push(Object.fromEntries(headers));

        return null;
      }),
    },
  });

  const { api } = fake(lists, {
    list: () => ({
      status: "ok",
      data: null,
      headers: { Link: undefined, "X-Total": "1" },
    }),
  });

  await collect(api.list.all());

  expect(seen).toEqual([
    { "content-type": "application/json", "x-total": "1" },
  ]);
});

test("a fake cannot say what no JSON can carry", async () => {
  const dates = dial({
    url: "https://x.test",
    calls: {
      get: call("GET /x", { output: z.object({ at: z.date() }) }),
      find: call("GET /y", { output: z.object({ n: z.number() }) }),
      count: call("GET /z", { output: z.object({ n: z.number().nullish() }) }),
      weigh: call("GET /w", { output: z.bigint() }),
    },
  });

  const { api } = fake(dates, {
    get: () => ({ at: new Date(0) }),
    // @ts-expect-error nobody promised that there may be nothing
    find: () => undefined,
    count: () => ({ n: undefined }),
    weigh: () => 1n,
  });

  await expect(api.get()).rejects.toThrow("never could: at: ");
  await expect(api.find()).rejects.toThrow("never could: ");
  await expect(api.weigh()).rejects.toThrow(
    "The fake of weigh answers what the real one never could: no JSON can carry it",
  );
  expect(await api.count()).toEqual({ status: "ok", data: {} });
});

test("whoever gives up does not wait for a fake either", async () => {
  const reason = new Error("the user left");
  const stop = new AbortController();
  const { signal } = stop;

  const { api, sent } = fake(real, {
    a: {
      get: () => {
        setTimeout(() => stop.abort(reason), 5);

        return new Promise<never>(() => {});
      },
    },
  });

  await expect(api.a.get(ab, { signal })).rejects.toBe(reason);
  expect(sent).toHaveLength(1);
}, 1_000);

test("a group that is named like something every object has was not described", async () => {
  const strange = dial({
    url: "https://x.test",
    calls: { toString: { call: call("GET /x", { output: z.unknown() }) } },
  });

  const { api } = fake(strange, {});

  await expect(api.toString.call()).rejects.toThrow("Nobody said");

  // @ts-expect-error an answer is what a function returns
  const { api: misused } = fake(real, { a: { get: { n: 1 } } });

  await expect(misused.a.get(ab)).rejects.toThrow("Nobody said");
});

test("a fake of a fake is one too, and nobody asked the real one", async () => {
  const { api } = fake(real, { a: { get: () => ({ n: 1 }) } });
  const second = fake(api, { a: { get: () => ({ n: 2 }) } });

  expect(await second.api.a.get(ab)).toEqual({ status: "ok", data: { n: 2 } });
  expect(asked).toEqual([]);
});
