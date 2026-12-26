import { call, dial } from "src/index";
import { attack, fake, stress } from "src/testing";
import type { Connect } from "src/testing";
import { mail, payments } from "src/utils/shop.fixture";
import { expect, test } from "vitest";
import { z } from "zod";

type Shop = { payments: typeof payments; mail: typeof mail };

const to = "ada@example.test";

/** Charges, and then writes. One key does for both, as each company has its own book. */
const order = async ({ payments, mail }: Shop, key: string) => {
  const paid = await payments.charge({ cents: 100 }, { key });

  if (paid.status !== "ok") {
    return paid.status;
  }

  return (await mail.letters.send({ to }, { key })).status;
};

const untilDone = async (run: () => Promise<string>) => {
  for (;;) {
    const status = await run();

    if (status !== "unavailable") {
      return status;
    }
  }
};

const answers = () => ({
  payments: { charge: () => ({ id: "charge-1" }) },
  mail: { letters: { send: () => ({ id: "letter-1" }) } },
});

test("one fake of several companies has what went to all of them, in the order it went", async () => {
  const { api, sent } = fake({ payments, mail }, answers());

  expect(await order(api, "order-1")).toBe("ok");
  expect(sent).toEqual([
    { call: "payments.charge", input: { cents: 100 }, key: "order-1" },
    { call: "mail.letters.send", input: { to }, key: "order-1" },
  ]);

  // Each of them is an API like the one that it was made from.
  const { api: again } = fake(api.mail, {
    letters: { send: () => ({ id: "letter-2" }) },
  });

  expect(await again.letters.send({ to }, { key: "order-1" })).toEqual({
    status: "ok",
    data: { id: "letter-2" },
  });
});

test("a story goes through several companies, and each has its own book of keys", async () => {
  const { stories } = await attack(
    { payments, mail },
    {
      answers,
      act: async (shop) => untilDone(() => order(shop, "order-1")),
      check: ({ result, done }) => {
        const names = done.map(({ call }) => call);

        expect(names).toEqual(
          result === "ok" ? ["payments.charge", "mail.letters.send"] : [],
        );
      },
    },
  );

  expect(stories).toBeGreaterThan(100);
});

test("a story finds what goes wrong between two companies", async () => {
  const attacking = attack(
    { payments, mail },
    {
      answers,
      act: async (shop) => {
        const paid = await untilDone(
          async () =>
            (await shop.payments.charge({ cents: 1 }, { key: "a" })).status,
        );

        // Wrong: nobody looks whether it went out.
        if (paid === "ok") {
          await shop.mail.letters.send({ to }, { key: "a" });
        }
      },
      check: ({ done }) => {
        expect(done.length === 1, "paid, and nobody wrote").toBe(false);
      },
    },
  );

  await expect(attacking).rejects.toThrow(
    [
      "paid, and nobody wrote: expected true to be false // Object.is equality",
      "",
      '  1. payments.charge with the key "a"',
      '  2. mail.letters.send with the key "a", but they are broken',
    ].join("\n"),
  );
});

test("many orders at once go to several companies, each with its own client", async () => {
  const heads = new Map<string, Set<string>>();

  const { problems, answers: heard } = await stress(
    { payments, mail },
    {
      answers,
      act: async (shop, run) => untilDone(() => order(shop, `order-${run}`)),
      check: ({ results, done }) => {
        expect(results).toEqual(Array.from({ length: 50 }, () => "ok"));
        expect(done).toHaveLength(100);
      },
      troubles: { offline: 0.1, broken: 0.1, "too slow": 0 },
      client: { timeout: "1s" },
    },
  ).run({
    times: 50,
    connect: async (respond) => ({
      fetch: async (address, request) => {
        const { host } = new URL(address);
        const names = heads.get(host) ?? new Set();

        heads.set(host, names);
        new Headers(request.headers).forEach((_value, name) => names.add(name));

        return respond(new Request(address, request));
      },
      close: async () => {},
    }),
  });

  expect(problems).toEqual([]);
  expect(new Set(Object.keys(heard))).toEqual(
    new Set(["payments.charge", "mail.letters.send"]),
  );
  // This one tries again by itself, and that one never does.
  expect(heard["payments.charge"]?.["ok"]).toBeGreaterThan(49);
  expect(heads.get("pay.test")?.has("idempotency-key")).toBe(true);
  expect(heads.get("mail.test")?.has("idempotency-key")).toBe(false);
  expect(heads.get("mail.test")?.has("x-request-id")).toBe(true);
});

test("two descriptions of one company have one book of keys", async () => {
  const describe = (url: string) =>
    dial({
      url,
      calls: {
        add: call("POST /things", { output: z.null(), key: "required" }),
      },
    });

  const customers = describe("https://shop.test/v1");

  const useOneKey = async (orders: typeof customers) =>
    attack(
      { customers, orders },
      {
        answers: () => ({
          customers: { add: () => null },
          orders: { add: () => null },
        }),
        act: async (shop) => {
          await shop.customers.add({}, { key: "job-1" });
          await shop.orders.add({}, { key: "job-1" });
        },
        check: () => {},
      },
    );

  await expect(useOneKey(describe("https://shop.test/v2"))).rejects.toThrow(
    'orders.add got the key "job-1", which came with something else before.',
  );
  await useOneKey(describe("https://mail.test/v1"));
});

test.each([
  { title: "one API under two names", again: payments },
  {
    title: "two descriptions of one company",
    again: dial(payments["~dial"]),
  },
])(
  "$title: the same call with the same key is the same order",
  async ({ again }) => {
    const shop = { first: payments, second: again };

    const said = () => ({
      first: { charge: () => ({ id: "charge-1" }) },
      second: { charge: () => ({ id: "charge-1" }) },
    });

    // The queue asks through one of them, and whoever cleans up asks through the other one.
    const charge = async ({ first, second }: typeof shop, key: string) => {
      const { status } = await first.charge({ cents: 100 }, { key });

      if (status !== "unavailable") {
        return status;
      }

      return (await second.charge({ cents: 100 }, { key })).status;
    };

    const { stories } = await attack(shop, {
      answers: said,
      act: async (api) => charge(api, "order-1"),
      check: ({ done }) => {
        expect(done.length).toBeLessThan(2);
      },
    });

    const { problems, done } = await stress(shop, {
      answers: said,
      troubles: { broken: 0.2, "too busy": 0, "too slow": 0, offline: 0.4 },
      client: { tries: 1 },
      times: 50,
      act: async (api, run) => charge(api, `order-${run}`),
    }).run();

    expect(stories).toBeGreaterThan(5);
    expect(problems).toEqual([]);
    expect(done).toBeLessThanOrEqual(50);
  },
);

test("one key for two things ends the call at once, also for whoever asks again until it is done", async () => {
  const describe = (path: string) =>
    dial({
      url: `https://api.shop.test/${path}`,
      calls: {
        send: call("POST /new", {
          input: z.object({ what: z.string() }),
          output: z.null(),
          key: "required",
        }),
      },
    });

  const { problems, unheard, requests } = await stress(
    { payments: describe("payments"), letters: describe("letters") },
    {
      answers: () => ({
        payments: { send: () => null },
        letters: { send: () => null },
      }),
      troubles: { broken: 0, "too busy": 0, "too slow": 0, offline: 0 },
      times: 3,
      act: async ({ payments, letters }, run) => {
        const key = `job-${run}`;

        await payments.send({ what: "a" }, { key });

        return untilDone(async () => {
          const { status } = await letters.send({ what: "b" }, { key });

          return status;
        });
      },
    },
  ).run();

  expect(problems).toHaveLength(3);
  expect(problems[0]).toEqual({
    message:
      'letters.send got the key "job-1", which came with something else before. A key names one intention.',
    times: 1,
    run: 1,
  });
  // The letter was never written, so there is none that nobody heard of. And nobody tried that one again.
  expect({ unheard, requests }).toEqual({ unheard: 0, requests: 6 });
});

test("one API under two names has one client, and so one limit", async () => {
  let opened = 0;

  const connect: Connect = async (respond) => {
    opened += 1;

    return {
      fetch: async (address, request) => respond(new Request(address, request)),
      close: async () => {},
    };
  };

  const plan = stress(
    { first: payments, second: payments },
    {
      answers: () => ({
        first: { charge: () => ({ id: "1" }) },
        second: { charge: () => ({ id: "2" }) },
      }),
      act: async ({ first, second }, run) => {
        await first.charge({ cents: run }, { key: `${run}-first` });
        await second.charge({ cents: run }, { key: `${run}-second` });
      },
      times: 2,
    },
  );

  const { problems, answers: heard } = await plan.run({ connect });

  expect({ problems, opened }).toEqual({ problems: [], opened: 1 });
  expect(Object.keys(heard)).toEqual(["first.charge", "second.charge"]);
});

test("no line stays open when a company cannot be opened", async () => {
  const open = new Set<number>();

  const openShop = async (lines: number, client: { tries?: number }) => {
    let opened = 0;

    return stress(
      { payments, mail },
      { answers, act: async () => {}, client },
    ).run({
      connect: async (respond) => {
        const line = opened;

        if (line === lines) {
          throw new Error("no line is left");
        }

        opened += 1;
        open.add(line);

        return {
          fetch: async (address, request) =>
            respond(new Request(address, request)),
          close: async () => open.delete(line),
        };
      },
    });
  };

  await expect(openShop(1, {})).rejects.toThrow("no line is left");
  await expect(openShop(2, { tries: 0 })).rejects.toThrow("tries");
  expect(open.size).toBe(0);
});
