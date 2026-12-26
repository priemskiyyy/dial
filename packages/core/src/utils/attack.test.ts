import { bearer, call, dial } from "src/index";
import type { DialOptions } from "src/index";
import { attack } from "src/testing";
import type { FakeAnswers } from "src/testing";
import { catchError } from "src/utils/catchError.fixture";
import { sleepOnTimer } from "src/utils/internal/sleepOnTimer";
import { prints } from "src/utils/prints.fixture";
import { expect, test } from "vitest";
import { z } from "zod";

type Api = typeof prints;

type Calls = (typeof prints)["~dial"]["calls"];

const order = {
  quote: { text: "Less, but better." },
  address: { street: "Torstr. 1", city: "Berlin" },
};

const price = { amount: 1, currency: "EUR" };

/** A printer that counts its prints. */
const answers = (): FakeAnswers<Calls> => {
  let count = 0;

  return {
    prints: {
      get: ({ print }) => ({ id: print, state: "SENT", price }),
      order: () => {
        count += 1;

        return { id: `print-${count}`, state: "PRINTING", price };
      },
    },
  };
};

/** A job as a queue runs it: again and again, until they are there. */
const orderWithKey = (createKey: () => string) => async (api: Api) => {
  for (;;) {
    const answer = await api.prints.order(order, { key: createKey() });

    if (answer.status !== "unavailable") {
      return answer.status;
    }
  }
};

test("one key for one intention: whatever goes wrong, it is ordered once at most", async () => {
  const seen = new Set<string>();

  const { stories } = await attack(prints, {
    answers,
    act: orderWithKey(() => "job-1"),
    check: ({ result, done }) => {
      seen.add(`${result} ${done.length}`);
      expect(done).toHaveLength(result === "ok" ? 1 : 0);
    },
  });

  expect([...seen].sort()).toEqual(["no money 0", "ok 1", "wrong address 0"]);
  // Nothing goes wrong: 1. Once: they are away for each of 4 reasons, or do it and are away for each of 4, or say one of 2 names. Then it asks again behind the first 8: behind 4 of them all of that can happen once more, and behind the other 4 they can only be away, as it is done.
  expect(stories).toBe(1 + 10 + 4 * 10 + 4 * 4);
});

test("a new key for every try orders twice, and the story says how", async () => {
  const attacking = attack(prints, {
    answers,
    act: async (api) => {
      let count = 0;

      return orderWithKey(() => {
        count += 1;

        return `try-${count}`;
      })(api);
    },
    check: ({ done }) => {
      expect(done.length).toBeLessThan(2);
    },
  });

  await expect(attacking).rejects.toThrow(
    [
      "expected 2 to be less than 2",
      "",
      '  1. prints.order with the key "try-1", but the answer is lost',
      '  2. prints.order with the key "try-2"',
    ].join("\n"),
  );
});

test("the shortest story comes first, also when a longer one was possible earlier", async () => {
  const attacking = attack(prints, {
    answers,
    act: async (api) => {
      const first = await api.prints.get({ print: "print-1" });
      const second = await api.prints.get({ print: "print-2" });

      return [first.status, second.status];
    },
    check: ({ result }) => {
      expect(result).not.toEqual(["ok", "not found"]);
    },
  });

  await expect(attacking).rejects.toThrow(
    '  1. prints.get\n  2. prints.get answers "not found"',
  );
});

test("a read is never lost behind the work, because there is none", async () => {
  const seen: string[] = [];

  const { stories } = await attack(prints, {
    answers,
    act: async (api) => api.prints.get({ print: "print-1" }),
    check: ({ result, done, sent }) => {
      seen.push(result.status);
      expect(done).toHaveLength(result.status === "ok" ? 1 : 0);
      expect(sent).toHaveLength(1);
    },
  });

  expect(seen).toEqual([
    "ok",
    "unavailable",
    "unavailable",
    "unavailable",
    "unavailable",
    "not found",
  ]);
  expect(stories).toBe(6);
});

/** What came back for one call, and whether they did it, in every story. */
const findEnds = async (options: Partial<DialOptions>, key?: "required") => {
  const ends = new Set<string>();

  const pay = { output: z.null(), key };

  const api = dial({
    url: "https://x.test",
    ...options,
    calls: { pay: call("POST /pay", pay) },
  });

  await attack(api, {
    answers: () => ({ pay: () => null }),
    act: ({ pay }) => pay({}, { key: "job-1" }),
    check: ({ result, done }) => {
      if (result.status === "unavailable") {
        ends.add(`${result.because} ${done.length}`);
      }
    },
  });

  return [...ends].sort();
};

test("what is gone may be gone because of an earlier try", async () => {
  const findGone = async (options: Partial<DialOptions>, key?: "required") => {
    const api = dial({
      url: "https://x.test",
      ...options,
      calls: {
        cancel: call("DELETE /a", {
          output: z.null(),
          errors: { 404: "not found", 409: "in print" },
          key,
        }),
      },
    });

    const ends = new Set<string>();

    await attack(api, {
      answers: () => ({ cancel: () => null }),
      act: ({ cancel }) => cancel({}, { key: "job-1" }),
      check: ({ result, done }) => {
        ends.add(`${result.status} ${done.length}`);
      },
    });

    return [...ends].filter((end) => /not found|in print/.test(end)).sort();
  };

  expect(await findGone({})).toEqual([
    "in print 0",
    "not found 0",
    "not found 1",
  ]);
  expect(await findGone({ tries: 1 })).toEqual(["in print 0", "not found 0"]);
  // With a key, the second try gets the answer of the first one.
  expect(await findGone({}, "required")).toEqual(["in print 0", "not found 0"]);
});

test("one name for two answers is one story", async () => {
  const api = dial({
    url: "https://x.test",
    calls: {
      cancel: call("DELETE /a", {
        output: z.null(),
        errors: { 404: "gone", 410: "gone" },
      }),
    },
  });

  const { stories } = await attack(api, {
    answers: () => ({ cancel: () => null }),
    act: ({ cancel }) => cancel(),
    check: () => {},
  });

  // All is well, four times not done, four times done, "gone" at once, and "gone" at the second try.
  expect(stories).toBe(11);
});

test("no reason tells whether they did it, but one", async () => {
  const all = ["broken", "offline", "too busy", "too slow"];
  const either = all.flatMap((because) => [`${because} 0`, `${because} 1`]);

  expect(await findEnds({}, "required")).toEqual(either);

  // Asked only once, whoever is too busy did not begin.
  const once = either.filter((one) => one !== "too busy 1");

  expect(await findEnds({ tries: 1 }, "required")).toEqual(once);
  expect(await findEnds({})).toEqual(once);
});

test("a key is honoured: they do it once, and say the same again", async () => {
  await attack(prints, {
    answers,
    troubles: 0,
    act: async (api) => [
      await api.prints.order(order, { key: "job-1" }),
      await api.prints.order(order, { key: "job-1" }),
      await api.prints.order(order, { key: "job-2" }),
    ],
    check: ({ result, done, sent }) => {
      expect(result).toMatchObject([
        { data: { id: "print-1" } },
        { data: { id: "print-1" } },
        { data: { id: "print-2" } },
      ]);
      expect(done.map(({ key }) => key)).toEqual(["job-1", "job-2"]);
      expect(sent).toHaveLength(3);
    },
  });
});

test("a refusal is not remembered: with the same key, they may say yes later", async () => {
  let isRich = false;

  await attack(prints, {
    troubles: 0,
    answers: () => ({
      prints: {
        order: () => {
          if (!isRich) {
            return { status: "no money" };
          }

          return { id: "print-1", state: "PRINTING", price };
        },
      },
    }),
    act: async (api) => {
      const first = await api.prints.order(order, { key: "job-1" });

      isRich = true;

      const second = await api.prints.order(order, { key: "job-1" });

      return [first.status, second.status];
    },
    check: ({ result, done }) => {
      expect(result).toEqual(["no money", "ok"]);
      expect(done).toHaveLength(1);
    },
  });
});

test("whoever throws tells the story as well", async () => {
  const attacking = attack(prints, {
    answers,
    act: async (api) => {
      const answer = await api.prints.get({ print: "print-1" });

      if (answer.status === "unavailable") {
        throw new Error("nobody thought of that");
      }
    },
    check: () => {},
  });

  await expect(attacking).rejects.toThrow(
    "nobody thought of that\n\n  1. prints.get, but they are broken",
  );
  await expect(attacking).rejects.toMatchObject({
    cause: { message: "nobody thought of that" },
  });
});

test("whoever asks forever is stopped", async () => {
  const attacking = attack(prints, {
    answers,
    troubles: 0,
    act: async (api) => {
      for (;;) {
        await api.prints.get({ print: "print-1" });
      }
    },
    check: () => {},
  });

  const last = Array.from(
    { length: 20 },
    (_, index) => `  ${981 + index}. prints.get`,
  );

  await expect(attacking).rejects.toThrow(
    [
      "One story has more than 1000 calls. Who stops it?",
      "",
      "  980 calls before",
      ...last,
    ].join("\n"),
  );
});

test("one key for two intentions is refused, as the second one would never be done", async () => {
  const attacking = attack(prints, {
    answers,
    act: async (api) => {
      await api.prints.order(order, { key: "today" });
      await api.prints.order(
        { ...order, quote: { text: "Another one." } },
        { key: "today" },
      );
    },
    check: () => {},
  });

  await expect(attacking).rejects.toThrow(
    'prints.order got the key "today", which came with something else before.',
  );
});

test("a key that they refused still belongs to what it came with", async () => {
  const retry = async (text: string) =>
    attack(prints, {
      answers,
      troubles: 1,
      act: async (api) => {
        const { status } = await api.prints.order(order, { key: "today" });

        if (status !== "no money") {
          return status;
        }

        const again = { ...order, quote: { text } };

        return (await api.prints.order(again, { key: "today" })).status;
      },
      check: () => {},
    });

  // Somebody filled the account meanwhile.
  await retry(order.quote.text);

  await expect(retry("A shorter one.")).rejects.toThrow(
    [
      'prints.order got the key "today", which came with something else before. A key names one intention.',
      "",
      '  1. prints.order with the key "today" answers "no money"',
      '  2. prints.order with the key "today"',
    ].join("\n"),
  );
});

test("one key for two calls is refused as well, as many companies do", async () => {
  const api = dial({
    url: "https://x.test",
    calls: {
      order: call("POST /orders", { output: z.null(), key: "required" }),
      ship: call("POST /parcels", { output: z.null(), key: "required" }),
    },
  });

  const attacking = attack(api, {
    answers: () => ({ order: () => null, ship: () => null }),
    act: async ({ order, ship }) => {
      await order({}, { key: "job-1" });
      await ship({}, { key: "job-1" });
    },
    check: () => {},
  });

  await expect(attacking).rejects.toThrow(
    'ship got the key "job-1", which came with something else before.',
  );
});

test("one key for two methods of one address is refused too", async () => {
  const output = z.null();

  const api = dial({
    url: "https://x.test",
    calls: {
      open: call("POST /shop", { output, key: "required" }),
      close: call("PATCH /shop", { output, key: "required" }),
    },
  });

  const attacking = attack(api, {
    answers: () => ({ open: () => null, close: () => null }),
    act: async ({ open, close }) => {
      await open({}, { key: "today" });
      await close({}, { key: "today" });
    },
    check: () => {},
  });

  await expect(attacking).rejects.toThrow(
    'close got the key "today", which came with something else before.',
  );
});

test("what stands in the path belongs to the input that a key goes with", async () => {
  const invoices = dial({
    url: "https://x.test",
    auth: bearer("s"),
    calls: {
      pay: call("POST /invoices/:invoice/pay", {
        output: z.null(),
        key: "required",
      }),
    },
  });

  const attacking = attack(invoices, {
    answers: () => ({ pay: () => null }),
    act: async (api) => {
      await api.pay({ invoice: "a" }, { key: "today" });
      await api.pay({ invoice: "b" }, { key: "today" });
    },
    check: () => {},
  });

  await expect(attacking).rejects.toThrow(
    'pay got the key "today", which came with something else before.',
  );
});

test("two that come at once with one key are one", async () => {
  await attack(prints, {
    answers,
    troubles: 0,
    act: async (api) =>
      Promise.all([
        api.prints.order(order, { key: "job-1" }),
        api.prints.order(order, { key: "job-1" }),
      ]),
    check: ({ result: [first, second], done }) => {
      expect(first).toEqual(second);
      expect(done).toHaveLength(1);
    },
  });
});

test("a fake that breaks did nothing, so the same key may come again", async () => {
  let isBroken = true;

  await attack(prints, {
    troubles: 0,
    answers: () => ({
      prints: {
        order: () => {
          if (isBroken) {
            throw new Error("not today");
          }

          return { id: "print-1", state: "PRINTING", price };
        },
      },
    }),
    act: async (api) => {
      await expect(api.prints.order(order, { key: "job-1" })).rejects.toThrow(
        "not today",
      );

      isBroken = false;

      await api.prints.order(order, { key: "job-1" });
    },
    check: ({ done }) => {
      expect(done).toHaveLength(1);
    },
  });
});

test("pages are asked for one by one, and each of them can fail", async () => {
  const attacking = attack(prints, {
    answers: () => ({
      prints: {
        list: (_input, { page }) => ({
          prints: [],
          next: page === null ? "?page=2" : null,
        }),
      },
    }),
    act: async (api) => {
      const all = [];

      for await (const page of api.prints.list.all()) {
        all.push(page);
      }

      return all.length;
    },
    check: ({ result }) => {
      expect(result).toBe(2);
    },
  });

  await expect(attacking).rejects.toThrow(
    'prints.list stopped at page 1: unavailable, because "broken". Ask again in 1m.\n\n  1. prints.list, but they are broken',
  );
});

test("a call that was given up is not in the story", async () => {
  await attack(prints, {
    answers,
    act: async (api) => {
      await expect(
        api.prints.get({ print: "1" }, { signal: AbortSignal.abort() }),
      ).rejects.toThrow("aborted");
    },
    check: ({ sent }) => {
      expect(sent).toEqual([]);
    },
  });
});

test("whoever gives up while they work does not wait, and the work is done all the same", async () => {
  const { stories } = await attack(prints, {
    troubles: 0,
    answers: () => ({
      prints: {
        order: async () => {
          await sleepOnTimer(20);

          return { id: "print-1", state: "PRINTING", price };
        },
      },
    }),
    act: async (api) => {
      const signal = AbortSignal.timeout(5);

      await expect(
        api.prints.order(order, { key: "job-1", signal }),
      ).rejects.toThrow("timeout");
      await sleepOnTimer(30);
    },
    check: ({ sent, done }) => {
      expect(sent).toHaveLength(1);
      expect(done).toHaveLength(1);
    },
  });

  expect(stories).toBe(1);
});

test("says what is wrong with the test itself", async () => {
  await expect(
    attack(prints, {
      answers: () => ({}),
      act: async (api) => api.prints.get({ print: "print-1" }),
      check: () => {},
    }),
  ).rejects.toThrow("Nobody said what prints.get answers.");

  await expect(
    attack(prints, {
      answers,
      act: async () => {
        // Whoever throws something odd is told so.
        const odd: unknown = "a text";

        throw odd;
      },
      check: () => {},
    }),
  ).rejects.toThrow("Something was thrown that is no error.");

  await expect(
    attack(prints, { answers, act: () => {}, check: () => {}, troubles: -1 }),
  ).rejects.toThrow("a story cannot have -1 troubles");
});

test("what the test itself got wrong ends the story, also when the code catches everything", async () => {
  const status = async (asked: Promise<{ status: string }>) => {
    try {
      return (await asked).status;
    } catch {
      return "failed";
    }
  };

  const check = () => {};

  await expect(
    attack(prints, {
      answers: () => ({}),
      act: async (api) => status(api.prints.get({ print: "print-1" })),
      check,
    }),
  ).rejects.toThrow("Nobody said what prints.get answers.");

  // One key for two things.
  await expect(
    attack(prints, {
      answers,
      act: async (api) => {
        await status(api.prints.order(order, { key: "job-1" }));

        return status(
          api.prints.order(
            { ...order, quote: { text: "More" } },
            { key: "job-1" },
          ),
        );
      },
      check,
    }),
  ).rejects.toThrow("A key names one intention.");
});

test("a signal of the code is no mistake of the test", async () => {
  const told = new Set<string>();

  await attack(prints, {
    troubles: 0,
    answers: () => ({
      // Never answers, so only the signal ends it.
      prints: { get: () => new Promise<never>(() => {}) },
    }),
    act: async (api) => {
      const over = new AbortController();
      const asked = api.prints.get({ print: "1" }, { signal: over.signal });

      over.abort(new Error("enough"));

      const { message } = await catchError(asked);

      return message;
    },
    check: ({ result }) => {
      told.add(result);
    },
  });

  expect([...told]).toEqual(["enough"]);
});
