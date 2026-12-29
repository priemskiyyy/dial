import { inspect } from "node:util";
import { type } from "arktype";
import { bearer, call, dial, DialError, pages } from "src/index";
import type { Authenticate, DialOptions, Unavailable } from "src/index";
import { catchError } from "src/utils/catchError.fixture";
import { cleanMemory } from "src/utils/cleanMemory.fixture";
import { collect } from "src/utils/collect.fixture";
import { createCompany } from "src/utils/company.fixture";
import { fake } from "src/utils/fake";
import { findLeftovers } from "src/utils/findLeftovers.fixture";
import { sleepOnTimer } from "src/utils/internal/sleepOnTimer";
import { json } from "src/utils/json.fixture";
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";

const ab = { one: "1", two: "2" };
const url = "https://x.test";

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each<[string, Partial<DialOptions>, string]>([
  ["an address that is none", { url: "x.test" }, "is no URL"],
  ["no try at all", { tries: 0 }, "with 0 tries nothing is ever sent"],
  ["half a try", { tries: 1.5 }, "with 1.5 tries"],
  ["a time that is over", { timeout: "-1s" }, "is not a duration"],
  ["a limit of none", { limit: { times: 0, per: "1s" } }, "lets nobody"],
  ["a limit for no time", { limit: { times: 1, per: "0s" } }, "not a duration"],
  ["a header that is none", { keyHeader: "my key" }, "my key"],
])("%s is noticed at the start: ", (_name, options, reason) => {
  expect(() => dial({ url, calls: {}, ...options })).toThrow(reason);
});

test("a group may be named like a part of a call", async () => {
  const api = dial({
    url,
    fetch: async (address) => json({ address }),
    calls: {
      route: {
        route: call("GET /route", {
          output: z.object({ address: z.string() }),
        }),
      },
      ping: call("GET /ping", { output: z.unknown() }),
    },
  });

  expect(await api.route.route()).toEqual({
    status: "ok",
    data: { address: "https://x.test/route" },
  });
  expect((await api.ping()).status).toBe("ok");
});

test("asks the global fetch of the moment, so a mock of the network is asked too", async () => {
  const api = dial({
    url,
    calls: { ping: call("GET /ping", { output: z.literal("pong") }) },
  });

  vi.stubGlobal("fetch", async () => Response.json("pong"));

  expect(await api.ping()).toEqual({ status: "ok", data: "pong" });
});

test("every try asks for the secret again, and waits for it", async () => {
  let count = 0;

  const { api, asked } = createCompany([json({}, 503), json({ n: 1 })], {
    auth: async (headers) => {
      await Promise.resolve();
      count += 1;
      headers.set("x-api-key", `secret-${count}`);
      headers.set("idempotency-key", "not yours to choose");
    },
  });

  expect((await api.a.pay({ n: 1 }, { key: "job-1" })).status).toBe("ok");
  expect(asked.map(({ headers }) => Object.fromEntries(headers))).toEqual(
    ["secret-1", "secret-2"].map((secret) => ({
      accept: "application/json",
      "content-type": "application/json",
      "idempotency-key": "job-1",
      "x-api-key": secret,
    })),
  );
});

test("an auth whose own company is away makes the call unavailable, and nothing was sent", async () => {
  vi.useFakeTimers();

  try {
    const away: Unavailable = {
      status: "unavailable",
      because: "too busy",
      again: { in: "7s" },
    };

    let isAway = true;

    const { api, asked } = createCompany([json({ n: 1 }), json({ n: 2 })], {
      limit: { times: 1, per: "1m" },
      sleep: sleepOnTimer,
      auth: async (headers) => {
        if (isAway) {
          return away;
        }

        headers.set("x-api-key", "s");

        return undefined;
      },
    });

    // Without a key as well, as it never went out. And it takes no place of the limit.
    expect(await api.a.get(ab)).toEqual(away);
    expect(await api.a.add({ n: 1 })).toEqual(away);
    expect(asked).toHaveLength(0);

    isAway = false;

    expect((await api.a.get(ab)).status).toBe("ok");
    expect(asked).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

test("an auth that gives back something else only wrote the headers", async () => {
  for (const said of [{ status: "ok" }, "s", null, 0]) {
    const { api } = createCompany([json({ n: 1 })], {
      // @ts-expect-error in JavaScript an arrow gives back what stands there
      auth: () => said,
    });

    expect(await api.a.get(ab)).toEqual({ status: "ok", data: { n: 1 } });
  }
});

test("a secret that cannot be fetched is no line that is down", async () => {
  const { api, asked } = createCompany([], {
    auth: async () => {
      throw new Error("the vault is closed");
    },
  });

  await expect(api.a.get(ab)).rejects.toThrow("the vault is closed");
  expect(asked).toHaveLength(0);
});

test("the key goes where they look for it", async () => {
  const { api, asked } = createCompany([json({ n: 1 })], {
    keyHeader: "X-Request-Token",
  });

  await api.a.pay({ n: 1 }, { key: "job-1" });

  expect(asked[0]?.headers.get("x-request-token")).toBe("job-1");
  expect(asked[0]?.headers.has("idempotency-key")).toBe(false);
});

test("a form needs no key, and has a field that is named like a colon in the path", async () => {
  const asked: Request[] = [];

  const api = dial({
    url: "https://x.test",
    fetch: async (address, request) => {
      asked.push(new Request(address, request));

      return json({}, 503);
    },
    calls: {
      send: call("POST /messages:send", {
        body: "form",
        input: z.object({ send: z.string(), text: z.string() }),
        output: z.object({}),
      }),
    },
  });

  const { status } = await api.send({ send: "now", text: "hi" });

  expect(status).toBe("unavailable");
  expect(asked).toHaveLength(1);
  expect(asked[0]?.url).toBe("https://x.test/messages:send");
  expect(asked[0]?.headers.get("content-type")).toBe(
    "application/x-www-form-urlencoded",
  );
  expect(await asked[0]?.text()).toBe("send=now&text=hi");
});

test("a second try that meets the first one comes back later", async () => {
  const { api, asked, slept } = createCompany([
    new Error("cut"),
    json({}, 409),
    json({ n: 1 }),
  ]);

  expect(await api.a.pay({ n: 1 }, { key: "job-1" })).toEqual({
    status: "ok",
    data: { n: 1 },
  });
  expect(asked).toHaveLength(3);
  expect(slept).toHaveLength(2);
});

test("a first try that never ends is for later, with the same key", async () => {
  const { api } = createCompany([
    json({}, 502),
    json({}, 409),
    json({}, 409, { "retry-after": "90" }),
  ]);

  expect(await api.a.pay({ n: 1 }, { key: "job-1" })).toEqual({
    status: "unavailable",
    because: "too slow",
    again: { in: "90s" },
  });
});

test.each([
  ["the first thing they say", []],
  ["what they say after they were too busy to begin", [json({}, 429)]],
])("a 409 without a name is thrown when it is %s", async (_name, before) => {
  const { api } = createCompany([...before, json({}, 409)]);

  await expect(api.a.pay({ n: 1 }, { key: "job-1" })).rejects.toMatchObject({
    because: "unexpected",
  });
});

test("a 409 without a key is thrown, also behind a try that failed", async () => {
  const { api } = createCompany([json({}, 503), json({}, 409)]);

  await expect(api.a.get(ab)).rejects.toMatchObject({ because: "unexpected" });
});

test("a form says that it is one, and is tried again like any other body", async () => {
  const asked: { type: string | null; body: string }[] = [];

  const api = dial({
    url: "https://x.test",
    sleep: async () => {},
    fetch: async (url, request) => {
      const { headers } = new Request(url, request);

      asked.push({
        type: headers.get("content-type"),
        body: await new Response(request.body ?? null).text(),
      });

      return json({}, asked.length === 1 ? 503 : 200);
    },
    calls: {
      pay: call("POST /pay", {
        body: "form",
        input: z.object({ amount: z.number(), "metadata[job]": z.string() }),
        output: z.object({}),
        key: "required",
      }),
    },
  });

  const input = { amount: 5, "metadata[job]": "1" };

  expect((await api.pay(input, { key: "job-1" })).status).toBe("ok");
  expect(asked).toEqual(
    Array.from({ length: 2 }, () => ({
      type: "application/x-www-form-urlencoded",
      body: "amount=5&metadata%5Bjob%5D=1",
    })),
  );
});

test("an input without a body has no content-type", async () => {
  const { api, asked } = createCompany([json({ n: 1 })]);

  await api.a.get(ab);

  expect(asked).toEqual([
    {
      url: "https://x.test/a/1/b/2",
      method: "GET",
      body: undefined,
      headers: new Headers({
        accept: "application/json",
        authorization: "Bearer s",
      }),
    },
  ]);
});

test("a write without a key hands over a body that can be sent once", async () => {
  const bodies: unknown[] = [];

  const { api } = createCompany([], {
    fetch: async (_address, { body }) => {
      bodies.push(body);

      return json({ n: 1 });
    },
  });

  await api.a.add({ n: 1 });
  await api.a.pay({ n: 1 }, { key: "job-1" });
  await api.a.get(ab);

  expect(bodies).toEqual([expect.any(ReadableStream), '{"n":1}', undefined]);
});

test("tries as often as it is told, and says why it stopped", async () => {
  const failures: [() => Response | Error, string][] = [
    [() => json({}, 500), "broken"],
    [() => json({}, 408), "too slow"],
    [() => new TypeError("no line"), "offline"],
    [() => json({}, 429), "too busy"],
  ];

  for (const [failure, because] of failures) {
    const { api, asked, slept } = createCompany(
      Array.from({ length: 4 }, failure),
      { tries: 4 },
    );

    expect(await api.a.get(ab)).toMatchObject({
      status: "unavailable",
      because,
    });
    expect(asked).toHaveLength(4);
    expect(slept).toHaveLength(3);
  }
});

test("one try is one try, also with a key", async () => {
  const { api, asked } = createCompany([json({}, 500)], { tries: 1 });

  await api.a.pay({ n: 1 }, { key: "job-1" });

  expect(asked).toHaveLength(1);
});

test("PUT and DELETE are tried again, PATCH and POST are not", async () => {
  const output = z.unknown();
  let count = 0;

  const api = dial({
    url,
    sleep: async () => {},
    fetch: async () => {
      count += 1;

      return json({}, 500);
    },
    calls: {
      put: call("PUT /x", { output }),
      delete: call("DELETE /x", { output }),
      patch: call("PATCH /x", { output }),
      post: call("POST /x", { output }),
    },
  });

  const counts: number[] = [];

  for (const one of [api.put, api.delete, api.patch, api.post]) {
    count = 0;
    await one();
    counts.push(count);
  }

  expect(counts).toEqual([3, 3, 1, 1]);
});

test("a wait that they asked for is kept, for 503 as for 429", async () => {
  // The shortest wait there is, because only that one can be too short.
  vi.spyOn(Math, "random").mockReturnValue(0);

  for (const status of [429, 503]) {
    const little = createCompany([
      json({}, status, { "retry-after": "3" }),
      json({ n: 1 }),
    ]);

    await little.api.a.get(ab);
    expect(little.slept).toEqual([3_000]);

    const long = createCompany([json({}, status, { "retry-after": "600" })]);

    expect(await long.api.a.get(ab)).toMatchObject({ again: { in: "600s" } });
    expect(long.slept).toEqual([]);
  }
});

test("an answer in another shape is thrown at once, and says where it is wrong but not what was in it", async () => {
  const { api, asked } = createCompany([
    json({ n: "4111 1111 1111 1111" }),
    new Response("<html>Sign in</html>"),
    new Response(""),
  ]);

  const reasons = [
    /^x\.test: a\.get answered in another shape: n: (?!.*4111)/,
    /^x\.test: a\.get answered with something that is not JSON\.$/,
    /^x\.test: a\.get answered in another shape: /,
  ];

  for (const reason of reasons) {
    const error = await catchError(api.a.get(ab));

    expect(error).toBeInstanceOf(DialError);
    expect(error).toMatchObject({ name: "DialError", because: "changed" });
    expect(error.message).toMatch(reason);
  }

  expect(asked).toHaveLength(3);
});

test("a schema that breaks is a bug of its own, and no line that is down", async () => {
  const api = dial({
    url,
    fetch: async () => json({}),
    calls: {
      get: call("GET /x", {
        output: z.unknown().transform(() => {
          throw new RangeError("a bug in the schema");
        }),
      }),
    },
  });

  await expect(api.get()).rejects.toThrow(RangeError);
});

test("an answer without a body is null", async () => {
  const api = dial({
    url,
    fetch: async () => new Response(null, { status: 204 }),
    calls: { cancel: call("DELETE /x", { output: z.null() }) },
  });

  expect(await api.cancel()).toEqual({ status: "ok", data: null });
});

test("a status that nobody named is thrown with a short piece of what they said", async () => {
  const { api } = createCompany([
    new Response("x".repeat(5_000), { status: 400 }),
    new Response(
      new ReadableStream({
        start: (controller) => controller.error(new Error("cut")),
      }),
      { status: 418 },
    ),
  ]);

  await expect(api.a.get(ab)).rejects.toThrow(
    new DialError(
      "unexpected",
      `x.test: a.get answered 400: ${"x".repeat(200)}`,
    ),
  );
  await expect(api.a.get(ab)).rejects.toThrow(
    new DialError("unexpected", "x.test: a.get answered 418: "),
  );
});

test("a write that is refused behind a lost answer says that it may be done", async () => {
  const cut = new Error("cut");

  const createShop = (answers: (Response | Error)[]) =>
    dial({
      url: "https://x.test",
      sleep: async () => {},
      fetch: async () => {
        const answer = answers.shift() ?? cut;

        if (answer instanceof Error) {
          throw answer;
        }

        return answer;
      },
      calls: {
        read: call("GET /x", { output: z.null() }),
        remove: call("DELETE /x", { output: z.null() }),
      },
    });

  await expect(createShop([cut, json({}, 404)]).remove()).rejects.toThrow(
    new DialError(
      "unexpected",
      "x.test: remove answered 404: {}. An earlier try may have done it.",
    ),
  );

  // Nothing can have been done.
  const calm = new DialError("unexpected", "x.test: remove answered 404: {}");

  await expect(createShop([json({}, 404)]).remove()).rejects.toThrow(calm);
  await expect(
    createShop([json({}, 429), json({}, 404)]).remove(),
  ).rejects.toThrow(calm);
  await expect(createShop([cut, json({}, 404)]).read()).rejects.toThrow(
    new DialError("unexpected", "x.test: read answered 404: {}"),
  );
});

test("a body that nobody reads is let go, or it keeps the line busy", async () => {
  const cancelled: number[] = [];

  const answer = (status: number) =>
    new Response(
      new ReadableStream({
        cancel: () => {
          cancelled.push(status);
        },
      }),
      { status },
    );

  const { api } = createCompany(
    [answer(404), answer(500), answer(401), answer(302)],
    { tries: 1 },
  );

  expect((await api.a.get(ab)).status).toBe("not found");
  expect((await api.a.get(ab)).status).toBe("unavailable");
  await expect(api.a.get(ab)).rejects.toThrow("(401)");
  await expect(api.a.get(ab)).rejects.toThrow("(302)");
  expect(cancelled).toEqual([404, 500, 401, 302]);
});

test("an answer that somebody cloned and forgot does not hold a call up", async () => {
  const answer = json({}, 404);

  answer.clone();

  expect(await createCompany([answer]).api.a.get(ab)).toEqual({
    status: "not found",
  });
});

test("a body that breaks while it is let go changes nothing", async () => {
  const { api } = createCompany([
    new Response(
      new ReadableStream({
        cancel: () => {
          throw new Error("no");
        },
      }),
      { status: 404 },
    ),
  ]);

  expect(await api.a.get(ab)).toEqual({ status: "not found" });
});

test("whoever gave up is told so, and nothing more is sent", async () => {
  const reason = new Error("the user left");
  const before = createCompany([]);

  await expect(
    before.api.a.get(ab, { signal: AbortSignal.abort(reason) }),
  ).rejects.toBe(reason);
  expect(before.asked).toHaveLength(0);

  const stop = new AbortController();

  const between = createCompany([json({}, 500), json({ n: 1 })], {
    sleep: async () => {
      stop.abort(reason);
    },
  });

  await expect(between.api.a.get(ab, { signal: stop.signal })).rejects.toBe(
    reason,
  );
  expect(between.asked).toHaveLength(1);
});

test("whoever gives up does not wait for a secret either", async () => {
  const reason = new Error("the user left");
  const stop = new AbortController();

  const { api, asked } = createCompany([], {
    auth: () => {
      setTimeout(() => stop.abort(reason), 5);

      return new Promise<void>(() => {});
    },
  });

  await expect(api.a.get(ab, { signal: stop.signal })).rejects.toBe(reason);
  expect(asked).toHaveLength(0);
}, 1_000);

test("whoever gives up while the secret is written sends nothing", async () => {
  const reason = new Error("the user left");
  const stop = new AbortController();

  const { api, asked } = createCompany([json({ n: 1 })], {
    auth: () => {
      stop.abort(reason);
    },
  });

  await expect(api.a.get(ab, { signal: stop.signal })).rejects.toBe(reason);
  expect(asked).toHaveLength(0);
});

test("everybody who waited for one fresh token still keeps to the limit", async () => {
  vi.useFakeTimers();

  try {
    const from = performance.now();
    const starts: number[] = [];
    const token = sleepOnTimer(1_000);

    const { api } = createCompany([], {
      limit: { times: 2, per: "200ms" },
      sleep: sleepOnTimer,
      auth: () => token,
      fetch: async () => {
        starts.push(performance.now() - from);

        return json({ n: 1 });
      },
    });

    const all = Array.from({ length: 6 }, async () => api.a.get(ab));

    await vi.advanceTimersByTimeAsync(1_400);
    await Promise.all(all);

    expect(starts).toEqual([1_000, 1_000, 1_200, 1_200, 1_400, 1_400]);
  } finally {
    vi.useRealTimers();
  }
});

test("the limit counts every call, once auth had to wait for one", async () => {
  vi.useFakeTimers();

  try {
    const from = performance.now();
    const starts: number[] = [];

    let token: string | undefined;

    const fetchToken = async () => {
      await sleepOnTimer(200);
      token = "fresh";
    };

    const { api } = createCompany([], {
      limit: { times: 2, per: "500ms" },
      sleep: sleepOnTimer,
      // The one that is kept needs no promise.
      auth: () => {
        if (token === undefined) {
          return fetchToken();
        }

        return undefined;
      },
      fetch: async () => {
        starts.push(performance.now() - from);

        return json({ n: 1 });
      },
    });

    const all = Array.from({ length: 6 }, async () => api.a.get(ab));

    await vi.advanceTimersByTimeAsync(1_200);
    await Promise.all(all);

    expect(starts).toEqual([200, 200, 700, 700, 1_200, 1_200]);
  } finally {
    vi.useRealTimers();
  }
});

test("a call that never went out takes nothing from the limit", async () => {
  let isDown = true;

  const { api, asked, slept } = createCompany([json({ n: 1 })], {
    limit: { times: 2, per: "1h" },
    auth: async () => {
      if (isDown) {
        throw new Error("no token");
      }
    },
  });

  for (let count = 0; count < 5; count += 1) {
    await expect(api.a.get(ab)).rejects.toThrow("no token");
  }

  isDown = false;
  await api.a.get(ab);

  expect(asked).toHaveLength(1);
  expect(slept).toEqual([]);
});

test("a fetch that knows nothing of signals holds nobody up", async () => {
  const { api } = createCompany([], {
    timeout: "20ms",
    fetch: async () => new Promise<Response>(() => {}),
  });

  expect(await api.a.add({ n: 1 })).toMatchObject({ because: "too slow" });

  const reason = new Error("the user left");
  const stop = new AbortController();
  const waiting = api.a.add({ n: 1 }, { signal: stop.signal });

  stop.abort(reason);
  await expect(waiting).rejects.toBe(reason);
});

test("too busy without a time is a second here, and a minute for a job", async () => {
  // As short as a wait can be.
  vi.spyOn(Math, "random").mockReturnValue(0);

  const { api, slept } = createCompany([json({}, 429), json({}, 429)], {
    tries: 2,
  });

  expect(await api.a.get(ab)).toEqual({
    status: "unavailable",
    because: "too busy",
    again: { in: "1m" },
  });
  expect(slept).toEqual([1_000]);
});

test("an answer of nothing but a new line is empty", async () => {
  const ping = dial({
    url: "https://x.test",
    auth: bearer("s"),
    fetch: async () => new Response("\n", { status: 201 }),
    calls: { ping: call("POST /ping", { output: z.null() }) },
  });

  expect(await ping.ping()).toEqual({ status: "ok", data: null });
});

test("a page for people is no answer, not even for a schema that takes nothing or everything", async () => {
  for (const output of [z.null(), z.void(), z.unknown()]) {
    const { ping } = dial({
      url: "https://x.test",
      fetch: async () => new Response("<h1>Please log in</h1>"),
      calls: { ping: call("POST /ping", { output }) },
    });

    await expect(ping()).rejects.toThrow(
      "x.test: ping answered with something that is not JSON.",
    );
  }
});

test("whoever left already asks nobody for a secret", async () => {
  const auth = vi.fn();
  const { api, asked } = createCompany([], { auth });
  const reason = new Error("the user left");

  await expect(
    api.a.get(ab, { signal: AbortSignal.abort(reason) }),
  ).rejects.toBe(reason);

  expect(auth).not.toHaveBeenCalled();
  expect(asked).toEqual([]);
});

test("an auth that fails for somebody who left is no mistake that nobody handles", async () => {
  const mistakes = vi.fn();

  process.on("unhandledRejection", mistakes);

  try {
    const reason = new Error("the user left");
    const stop = new AbortController();

    const { api } = createCompany([], {
      auth: async () => {
        stop.abort(reason);

        throw new Error("the vault is closed");
      },
    });

    await expect(api.a.get(ab, { signal: stop.signal })).rejects.toBe(reason);
    await sleepOnTimer(5);

    expect(mistakes).not.toHaveBeenCalled();
  } finally {
    process.off("unhandledRejection", mistakes);
  }
});

test("whoever gives up while a strange answer arrives is told so, and not of the answer", async () => {
  const reason = new Error("the user left");
  const stop = new AbortController();

  const { api } = createCompany([], {
    fetch: async (_address, { signal }) => {
      const body = new ReadableStream({
        start: (controller) => {
          signal?.addEventListener("abort", () => controller.error(reason));
        },
      });

      setTimeout(() => stop.abort(reason), 5);

      return new Response(body, { status: 418 });
    },
  });

  await expect(api.a.get(ab, { signal: stop.signal })).rejects.toBe(reason);
});

test("a signal that lives as long as the app remembers no call", async () => {
  const { signal } = new AbortController();
  const answers = Array.from({ length: 20 }, () => json({ n: 1 }));
  const { api } = createCompany([...answers, new Error("no line")]);

  for (const _answer of answers) {
    await api.a.get(ab, { signal });
  }

  expect(findLeftovers(signal)).toEqual([]);
});

test.each<[string, Partial<DialOptions>]>([
  ["auth", { auth: () => sleepOnTimer(60) }],
  ["the limit", { limit: { times: 1, per: "20ms" } }],
  ["the next try", { sleep: () => sleepOnTimer(60) }],
])(
  "such a signal is let go of behind %s, also when the memory was cleaned up meanwhile",
  async (_name, options) => {
    const { signal } = new AbortController();
    const some = Array.from({ length: 5 });

    const { api } = createCompany(
      [...some.map(() => json({}, 500)), ...some.map(() => json({ n: 1 }))],
      { sleep: sleepOnTimer, ...options },
    );

    // More than one, as the last one is held a little longer.
    const all = Promise.all(some.map(() => api.a.get(ab, { signal })));

    await cleanMemory();
    await all;

    expect(findLeftovers(signal)).toEqual([]);
  },
);

test("one object that is filled again for each order is sent as it was each time", async () => {
  const asked: unknown[] = [];

  class Place {
    city = "";
  }

  const api = dial({
    url: "https://api.example.test",
    fetch: async (_address, { body }) => {
      asked.push(await new Response(body).json());

      return json(null);
    },
    calls: {
      // Neither makes a new object, so what they give back is what they were given.
      any: call("POST /a", {
        input: z.object({ to: z.any() }),
        output: z.null(),
      }),
      type: call("POST /b", {
        input: type({ to: { city: "string" }, tags: "string[]" }),
        output: z.null(),
      }),
      book: call("POST /c", {
        input: z.object({ at: z.date() }),
        output: z.null(),
      }),
    },
  });

  const to = new Place();
  const tags: string[] = [];
  const at = new Date(0);
  const asking = [];

  for (const [index, city] of ["Berlin", "Paris"].entries()) {
    to.city = city;
    tags[0] = city;
    at.setTime(index);
    asking.push(api.any({ to }), api.type({ to, tags }), api.book({ at }));
  }

  to.city = "nowhere";
  at.setTime(9);
  await Promise.all(asking);

  expect(asked).toEqual([
    { to: { city: "Berlin" } },
    { to: { city: "Berlin" }, tags: ["Berlin"] },
    { at: "1970-01-01T00:00:00.000Z" },
    { to: { city: "Paris" } },
    { to: { city: "Paris" }, tags: ["Paris"] },
    { at: "1970-01-01T00:00:00.001Z" },
  ]);
});

test("a filter that is changed for the next list does not change this one", async () => {
  const asked: string[] = [];

  const { list } = dial({
    url: "https://x.test",
    fetch: async (address) => {
      asked.push(new URL(address).search);

      return json(null);
    },
    calls: {
      list: pages(
        call("GET /a", {
          input: z.object({ from: z.number() }),
          output: z.null(),
        }),
        () => null,
      ),
    },
  });

  const filter = { from: 1 };
  const first = list.all(filter);

  filter.from = 2;

  const second = list.all(filter);

  filter.from = 3;
  await collect(first);
  await collect(second);

  expect(asked).toEqual(["?from=1", "?from=2"]);
});

test("a wrong filter is told to whoever asks for a page, and to nobody else", async () => {
  const { list } = dial({
    url: "https://x.test",
    fetch: async () => json(null),
    calls: {
      list: pages(
        call("GET /a", {
          input: z.object({ from: z.number().positive() }),
          output: z.null(),
        }),
        () => null,
      ),
    },
  });

  // It would end the process, as nobody waits for it.
  const end = vi.fn();

  process.on("unhandledRejection", end);
  list.all({ from: -1 });
  await new Promise((resolve) => {
    setTimeout(resolve, 1);
  });
  process.off("unhandledRejection", end);
  expect(end).not.toHaveBeenCalled();

  await expect(collect(list.all({ from: -1 }))).rejects.toMatchObject({
    because: "wrong input",
  });
});

test("a `sleep` or an `auth` that waits for nothing is fine", async () => {
  const { api } = createCompany([json({}, 500), json({ n: 1 })], {
    sleep: vi.fn(),
    auth: vi.fn(),
  });

  expect(await api.a.get(ab)).toEqual({ status: "ok", data: { n: 1 } });
});

/** Leaves after so many turns of the event loop. When nobody was asked by then, it says how long the next call has to wait. */
const leaveAfter = async (
  turns: number,
  auth: Authenticate | undefined,
  pause: number,
) => {
  const { api, asked, slept } = createCompany([json({ n: 1 })], {
    limit: { times: 1, per: "1h" },
    auth,
  });

  const stop = new AbortController();
  const leaving = Promise.allSettled([api.a.get(ab, { signal: stop.signal })]);

  if (pause > 0) {
    await sleepOnTimer(pause);
  }

  for (let turn = 0; turn < turns; turn += 1) {
    await Promise.resolve();
  }

  stop.abort();
  await leaving;

  if (asked.length === 0) {
    await api.a.get(ab);
  }

  return slept;
};

test.each<[string, Authenticate | undefined, number]>([
  ["without auth", undefined, 0],
  ["behind auth", async () => {}, 0],
  // From here on, the limit counts behind `auth` as well.
  ["behind auth that takes a while", () => sleepOnTimer(1), 1],
])(
  "whoever leaves in the last moment before a request takes nothing from the limit, %s",
  async (_name, auth, pause) => {
    // How many turns a call needs is nobody's business, so this leaves at every one of them.
    for (let turns = 0; turns < 30; turns += 1) {
      expect([turns, await leaveAfter(turns, auth, pause)]).toEqual([
        turns,
        [],
      ]);
    }
  },
);

test("a try that is over leaves no timer behind", async () => {
  vi.useFakeTimers();

  try {
    const { api } = createCompany([json({ n: 1 }), new Error("no line")], {
      tries: 1,
    });

    await api.a.get(ab);
    await api.a.get(ab);

    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("the limit counts every try, and waits in the order of the calls", async () => {
  const { api, slept } = createCompany(
    [json({}, 500), json({ n: 1 }), json({ n: 2 })],
    { limit: { times: 1, per: "1h" } },
  );

  await api.a.get(ab);

  // One wait before the second try, and one for its turn.
  expect(slept).toHaveLength(2);
  expect(slept[1]).toBeGreaterThan(3_590_000);
});

test("goes through all pages, and stops loudly when one is away", async () => {
  const { api, asked } = createCompany([
    json({ n: 1, next: "?page=2" }),
    json({}, 500),
    json({}, 500),
    json({}, 500),
  ]);

  const got: number[] = [];

  const readAll = async () => {
    for await (const { n } of api.a.list.all()) {
      got.push(n);
    }
  };

  await expect(readAll()).rejects.toThrow(
    new DialError(
      "unexpected",
      'x.test: a.list stopped at page 2: unavailable, because "broken". Ask again in 1m.',
    ),
  );
  expect(got).toEqual([1]);
  expect(asked.map((one) => one.url)).toEqual([
    "https://x.test/a",
    ...Array.from({ length: 3 }, () => "https://x.test/a?page=2"),
  ]);
});

test("a list that stopped says how long they want to be left alone", async () => {
  const busy = Response.json(
    {},
    { status: 429, headers: { "retry-after": "3600" } },
  );

  const { api, asked } = createCompany([json({ n: 1, next: "?page=2" }), busy]);

  const readAll = async () => {
    for await (const { n } of api.a.list.all()) {
      expect(n).toBe(1);
    }
  };

  await expect(readAll()).rejects.toThrow(
    'a.list stopped at page 2: unavailable, because "too busy". Ask again in 3600s.',
  );
  expect(asked).toHaveLength(2);
});

test("a named answer stops the pages too, and says that it was the first one", async () => {
  const api = dial({
    url,
    fetch: async () => json({}, 404),
    calls: {
      list: pages(
        call("GET /x", { output: z.unknown(), errors: { 404: "gone" } }),
        () => null,
      ),
    },
  });

  await expect(api.list.all().next()).rejects.toThrow(
    "list stopped at page 1: gone.",
  );
});

test("asks for the next page only when somebody wants it", async () => {
  const { api, asked } = createCompany([
    json({ n: 1, next: "?page=2" }),
    json({ n: 2, next: "?page=3" }),
  ]);

  for await (const { n } of api.a.list.all()) {
    if (n === 1) {
      break;
    }
  }

  expect(asked).toHaveLength(1);
});

test("pages that go round in a circle stop", async () => {
  const { api, asked } = createCompany([
    json({ n: 1, next: "?page=2" }),
    json({ n: 2, next: "?page=3" }),
    json({ n: 3, next: "?page=2" }),
  ]);

  await expect(collect(api.a.list.all())).rejects.toThrow(
    "That would never end",
  );
  expect(asked).toHaveLength(3);
});

test("whoever changes a page that they got does not change which one is next", async () => {
  const { api } = createCompany([
    json({ n: 1, next: "?page=2" }),
    json({ n: 2, next: null }),
  ]);

  const got: number[] = [];

  for await (const page of api.a.list.all()) {
    got.push(page.n);
    page.next = page.next === null ? "?page=3" : null;
  }

  expect(got).toEqual([1, 2]);
});

test("a page that names only a place keeps the filter, as Stripe wants it", async () => {
  const asked: string[] = [];

  const calls = {
    list: pages(
      call("GET /payments?limit=2", {
        input: z.object({ "created[gte]": z.number() }),
        output: z.array(z.string()),
      }),
      (page, _headers, address) => {
        const last = page.at(-1);

        if (last === undefined) {
          return null;
        }

        address.searchParams.set("starting_after", last);

        return address.href;
      },
    ),
  };

  const answers = [["a", "b"], ["c"], []];

  const api = dial({
    url: "https://x.test/v1",
    fetch: async (address) => {
      asked.push(address);

      return json(answers.shift() ?? null);
    },
    calls,
  });

  await collect(api.list.all({ "created[gte]": 7 }));

  const first = "https://x.test/v1/payments?limit=2&created%5Bgte%5D=7";

  expect(asked).toEqual([
    first,
    `${first}&starting_after=b`,
    `${first}&starting_after=c`,
  ]);
});

test("a page may be named in a header, as GitHub does", async () => {
  const createPage = (link: string | null) =>
    Response.json([{ n: link === null ? 2 : 1 }], {
      headers: link === null ? {} : { link },
    });

  const answers = [
    createPage(
      '<https://x.test/repos?page=2>; rel="next", <https://x.test/repos?page=2>; rel="last"',
    ),
    createPage(null),
  ];

  const asked: string[] = [];

  const calls = {
    repos: pages(
      call("GET /repos", { output: z.array(z.object({ n: z.number() })) }),
      (_page, headers) =>
        headers.get("link")?.match(/<([^>]+)>; rel="next"/)?.[1] ?? null,
    ),
  };

  const api = dial({
    url: "https://x.test",
    fetch: async (url) => {
      asked.push(url);

      return answers.shift() ?? Response.error();
    },
    calls,
  });

  expect(await collect(api.repos.all())).toEqual([[{ n: 1 }], [{ n: 2 }]]);
  expect(asked).toEqual([
    "https://x.test/repos",
    "https://x.test/repos?page=2",
  ]);

  // A fake has the headers that it was given, and none otherwise.
  const { api: faked } = fake(api, {
    repos: (_input, { page }) => {
      if (page === null) {
        return {
          status: "ok",
          data: [{ n: 1 }],
          headers: { Link: '<https://x.test/repos?page=2>; rel="next"' },
        };
      }

      return [{ n: 2 }];
    },
  });

  expect(await collect(faked.repos.all())).toEqual([[{ n: 1 }], [{ n: 2 }]]);
});

test("the secret stays at home when the next page is somewhere else", async () => {
  const { api, asked } = createCompany([
    json({ n: 1, next: "https://evil.test/a?page=2" }),
  ]);

  const all = api.a.list.all();

  expect((await all.next()).value).toMatchObject({ n: 1 });
  await expect(all.next()).rejects.toThrow("The secret does not go there");
  expect(asked).toHaveLength(1);
});

test("nothing that is thrown or answered holds the secret", async () => {
  const secret = "s3cr3t-of-ours";

  const { api } = createCompany(
    [
      json({}, 401),
      json({}, 302, { location: "https://evil.test" }),
      json({ n: "x" }),
      json({}, 418),
      new TypeError("no line"),
    ],
    { auth: bearer(secret), tries: 1 },
  );

  for (let count = 0; count < 5; count += 1) {
    const got = await api.a.get(ab).catch((error: unknown) => error);

    const text =
      got instanceof Error
        ? `${got.stack} ${JSON.stringify(got)}`
        : JSON.stringify(got);

    expect(text).not.toContain(secret);
  }

  expect(JSON.stringify(api)).not.toContain(secret);
});

test("a secret that cannot stand in a header is not in the message either", async () => {
  const secret = "s3cr3t\nof ours";

  const ways: Authenticate[] = [
    (headers) => headers.set("x-api-key", secret),
    (headers) => headers.append("x-api-key", secret),
    (headers) => headers.set(secret, "x-api-key"),
    async (headers) => headers.set("x-api-key", secret),
  ];

  for (const auth of ways) {
    const { api, asked } = createCompany([], { auth });
    const error = await catchError(api.a.get(ab));

    expect(error.message).toContain("cannot stand in a header");
    expect(inspect(error)).not.toContain("s3cr3t");
    expect(asked).toHaveLength(0);
  }
});
