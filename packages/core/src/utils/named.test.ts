import { call, dial, DialError } from "src/index";
import { attack, fake, stress } from "src/testing";
import { catchError } from "src/utils/catchError.fixture";
import { json } from "src/utils/json.fixture";
import { openShop } from "src/utils/named.fixture";
import { expect, test } from "vitest";
import { z } from "zod";

const key = "job-1";

/** A shop that gives these answers, one after the other. */
const answerWith = (...answers: (() => Response)[]) => {
  const asked: string[] = [];

  const shop = openShop({
    fetch: async (address, { method }) => {
      asked.push(`${method} ${address}`);

      const answer = answers[asked.length - 1];

      if (answer === undefined) {
        throw new TypeError("fetch failed");
      }

      return answer();
    },
  });

  return { shop, asked };
};

test("a name comes with its data, as the schema gives them", async () => {
  const { shop } = answerWith(
    () => json({ missing: "250", secret: "x" }, 402),
    () => json({ missing: "250" }, 409),
  );

  expect(await shop.order({}, { key })).toEqual({
    status: "no money",
    data: { missing: 2.5 },
  });
  expect(await shop.order({}, { key })).toEqual({ status: "taken" });
});

test("two statuses with one name have the data that each of them describes", async () => {
  const { shop } = answerWith(
    () => json({ since: "monday" }, 404),
    () => json({ by: "you" }, 410),
    () => json({ by: "you" }, 423),
  );

  const order = "1";

  expect(await shop.remove({ order })).toEqual({
    status: "gone",
    data: { since: "monday" },
  });
  expect(await shop.remove({ order })).toEqual({
    status: "gone",
    data: { by: "you" },
  });
  expect(await shop.remove({ order })).toEqual({ status: "gone" });
});

test.each<[string, () => Response, string]>([
  [
    "in another shape",
    () => json({ missing: 250 }, 402),
    "shop.test: order answered 402 in another shape: missing: Invalid input: expected string, received number",
  ],
  [
    "as a page for people",
    () => new Response("<h1>Pay!</h1>", { status: 402 }),
    "shop.test: order answered 402 with something that is not JSON.",
  ],
  [
    "with nothing at all",
    () => new Response(null, { status: 402 }),
    "shop.test: order answered 402 in another shape: Invalid input: expected object, received null",
  ],
])(
  "data that come %s are thrown, and the message says the status",
  async (_name, answer, message) => {
    const { shop, asked } = answerWith(answer);
    const error = await catchError(shop.order({}, { key }));

    expect(error).toBeInstanceOf(DialError);
    expect(error).toMatchObject({ because: "changed", message });
    expect(asked).toHaveLength(1);
  },
);

test.each<[string, () => Response, string]>([
  [
    "in another shape",
    () => json({}, 402),
    "in another shape: missing: Invalid input: expected string, received undefined. An earlier try may have done it.",
  ],
  [
    "as a page for people",
    () => new Response("<h1>Pay!</h1>", { status: 402 }),
    "with something that is not JSON. An earlier try may have done it.",
  ],
])(
  "behind a try that was lost, data that come %s do not say that nothing was done",
  async (_name, answer, message) => {
    const { shop } = answerWith(() => {
      throw new TypeError("fetch failed");
    }, answer);

    const error = await catchError(shop.order({}, { key }));

    expect(error.message).toBe(`shop.test: order answered 402 ${message}`);
  },
);

test("whoever takes null for the data gets the name also where nobody can read them", async () => {
  const refusals = [
    new Response("<h1>Pay!</h1>", { status: 402 }),
    new Response(null, { status: 402 }),
    json({ missing: 3 }, 402),
  ];

  const { pay } = dial({
    url: "https://shop.test",
    fetch: async () => refusals.shift() ?? Response.error(),
    calls: {
      pay: call("POST /payments", {
        output: z.null(),
        errors: {
          402: {
            name: "declined",
            data: z.object({ missing: z.number() }).nullable(),
          },
        },
      }),
    },
  });

  expect(await pay()).toEqual({ status: "declined", data: null });
  expect(await pay()).toEqual({ status: "declined", data: null });
  expect(await pay()).toEqual({ status: "declined", data: { missing: 3 } });
});

test("a line that is cut in the middle of the data is tried again", async () => {
  const cut = () => {
    const body = new ReadableStream({
      start: (controller) => {
        controller.enqueue(new TextEncoder().encode('{"missing":'));
        controller.error(new TypeError("terminated"));
      },
    });

    return new Response(body, { status: 402 });
  };

  const { shop, asked } = answerWith(cut, () => json({ missing: "100" }, 402));

  expect(await shop.order({}, { key })).toEqual({
    status: "no money",
    data: { missing: 1 },
  });
  expect(asked).toHaveLength(2);
});

test("a name that every call has already is refused here too", () => {
  for (const name of ["ok", "unavailable"]) {
    expect(() =>
      call("GET /orders", {
        output: z.null(),
        // @ts-expect-error nobody could tell the two answers apart
        errors: { 404: { name, data: z.null() } },
      }),
    ).toThrow(`names an error "${name}"`);
  }
});

test("a fake says the data as the company would send them", async () => {
  const { api } = fake(openShop(), {
    order: () => ({ status: "no money", data: { missing: "250" } }),
    remove: ({ order }) => {
      if (order === "1") {
        return { status: "gone", data: { by: "you" } };
      }

      return { status: "gone" };
    },
  });

  expect(await api.order({}, { key })).toEqual({
    status: "no money",
    data: { missing: 2.5 },
  });
  expect(await api.remove({ order: "1" })).toEqual({
    status: "gone",
    data: { by: "you" },
  });
  expect(await api.remove({ order: "2" })).toEqual({ status: "gone" });
});

test("a fake cannot say data that the real one never could", async () => {
  const told = async (answers: Parameters<typeof fake>[1]) => {
    const { api } = fake(openShop(), answers);

    return (await catchError(api.order({}, { key }))).message;
  };

  expect(
    await told({ order: () => ({ status: "no money", data: { missing: 1 } }) }),
  ).toContain("never could: missing: Invalid input: expected string");
  expect(await told({ order: () => ({ status: "no money" }) })).toContain(
    "it has no data",
  );

  // Of one name at two statuses, it fits neither.
  const { api } = fake(openShop(), {
    // @ts-expect-error neither has a reason
    remove: () => ({ status: "gone", data: { why: "x" } }),
  });

  await expect(api.remove({ order: "1" })).rejects.toThrow("never could: by:");
  expect(
    await told({ order: () => ({ status: "taken", data: null }) }),
  ).toContain("nobody reads data beside this status");
  expect(
    await told({
      order: () => ({ status: "no money", data: { missing: "1" }, why: "x" }),
    }),
  ).toContain("nobody reads why beside this status");
});

const samples = {
  order: { "no money": { missing: "300" } },
  remove: { gone: { since: "monday" }, 410: { by: "you" } },
};

const answers = () => ({ order: () => ({ id: "1" }), remove: () => null });

test("attack tells a name with the sample that it was given", async () => {
  const told = new Set<string>();

  await attack(openShop(), {
    answers,
    samples,
    act: (api) => api.order({}, { key }),
    check: ({ result, done }) => {
      told.add(JSON.stringify(result));
      expect(done).toHaveLength(result.status === "ok" ? 1 : done.length);
    },
  });

  expect(told).toContain('{"status":"no money","data":{"missing":3}}');
  expect(told).toContain('{"status":"taken"}');
});

test("attack tells a name with data and without, where a call has both", async () => {
  const told = new Set<string>();

  await attack(openShop(), {
    answers,
    samples,
    act: (api) => api.remove({ order: "1" }),
    check: ({ result, done }) => {
      if (result.status === "gone") {
        told.add(`${JSON.stringify(result)} ${done.length}`);
      }
    },
  });

  expect([...told].sort()).toEqual([
    '{"status":"gone","data":{"by":"you"}} 0',
    '{"status":"gone","data":{"by":"you"}} 1',
    '{"status":"gone","data":{"since":"monday"}} 0',
    // The first try did it, and the second one found nothing any more.
    '{"status":"gone","data":{"since":"monday"}} 1',
    '{"status":"gone"} 0',
  ]);
});

test("attack does not skip what it has no sample for", async () => {
  const error = await catchError(
    attack(openShop(), {
      answers,
      act: (api) => api.order({}, { key }),
      check: () => {},
    }),
  );

  expect(error.message).toContain(
    'Nobody said what comes with "no money". Write it into `samples.order["no money"]`.',
  );
  expect(error.message).toContain('1. order with the key "job-1"');
});

test("attack wants a sample for each status, where one name has data of two kinds", async () => {
  const error = await catchError(
    attack(openShop(), {
      answers,
      samples: { ...samples, remove: { gone: { since: "monday" } } },
      act: (api) => api.remove({ order: "1" }),
      check: () => {},
    }),
  );

  expect(error.message).toContain(
    "The fake of remove answers what the real one never could: by: Invalid input: expected string, received undefined. Write what comes with 410 into `samples.remove[410]`.",
  );
});

const queue = dial({
  url: "https://queue.test",
  calls: {
    print: call("POST /prints", {
      output: z.null(),
      errors: {
        202: { name: "queued", data: z.object({ job: z.string() }) },
        402: "no money",
      },
      key: "required",
    }),
    tell: call("POST /tells", { output: z.null(), errors: { 202: "queued" } }),
  },
});

test("a 2xx that has a name was done, and for one key only once", async () => {
  const told = new Set<string>();

  await attack(queue, {
    answers: () => ({ print: () => null, tell: () => null }),
    samples: { print: { queued: { job: "7" } } },
    act: async (api) => [
      await api.print({}, { key }),
      await api.print({}, { key }),
      await api.tell(),
    ],
    check: ({ result: [first, second, third], done }) => {
      const names = done.map(({ call: name }) => name);

      told.add(
        `${first?.status} ${second?.status} ${third?.status} ${names.join(",")}`,
      );
    },
    troubles: 1,
  });

  expect(told).toContain("queued queued ok print,tell");
  expect(told).toContain("no money ok ok print,tell");
  expect(told).toContain("ok ok queued print,tell");
});

test("a stress counts a 2xx that has a name as well", async () => {
  const report = await stress(queue, {
    answers: () => ({
      print: () => ({ status: "queued", data: { job: "7" } }),
      tell: () => null,
    }),
    times: 20,
    act: async (api, run) => {
      const answer = await api.print({}, { key: `job-${run}` });

      return answer.status;
    },
    check: ({ results, done }) => {
      expect(done.length).toBeGreaterThanOrEqual(
        results.filter((status) => status === "queued").length,
      );
      expect(new Set(done.map((one) => one.key)).size).toBe(done.length);
      expect(done.length).toBeGreaterThan(0);
    },
  }).run();

  expect(report.problems).toEqual([]);
});

test("attack takes no sample that the company could never send", async () => {
  const error = await catchError(
    attack(openShop(), {
      answers,
      samples: {
        // @ts-expect-error a number is no text
        order: { "no money": { missing: 3 } },
      },
      act: (api) => api.order({}, { key }),
      check: () => {},
    }),
  );

  expect(error.message).toContain(
    "never could: missing: Invalid input: expected string",
  );
});

test("several companies have their samples under their names", async () => {
  const told = new Set<string>();

  await attack(
    { shop: openShop(), other: openShop({ url: "https://other.test" }) },
    {
      answers: () => ({ shop: answers(), other: answers() }),
      samples: { shop: samples, other: samples },
      act: ({ other }) => other.order({}, { key }),
      check: ({ result }) => {
        told.add(result.status);
      },
    },
  );

  expect(told).toContain("no money");
});

test("in a stress, the data go over the line", async () => {
  const report = await stress(openShop(), {
    answers: () => ({
      order: () => ({ status: "no money", data: { missing: "300" } }),
      remove: ({ order }) => {
        if (order === "1") {
          return { status: "gone", data: { by: "you" } };
        }

        return { status: "gone" };
      },
    }),
    troubles: { broken: 0, offline: 0, "too busy": 0, "too slow": 0 },
    times: 2,
    act: async (api, run) => {
      const refused = await api.order({}, { key: `job-${run}` });

      expect(refused).toEqual({ status: "no money", data: { missing: 3 } });

      return api.remove({ order: `${run}` });
    },
    check: ({ results }) => {
      expect(results).toContainEqual({ status: "gone", data: { by: "you" } });
      expect(results).toContainEqual({ status: "gone" });
    },
  }).run();

  expect(report.problems).toEqual([]);
  expect(report.answers).toEqual({
    order: { "no money": 2 },
    remove: { gone: 2 },
  });
});
