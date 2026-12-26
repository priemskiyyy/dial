import { once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { bearer, call, dial } from "src/index";
import type { Duration } from "src/index";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";

// A real server and real sockets, on this machine only.

type Hit = {
  url: string | undefined;
  auth: string | undefined;
  key: string | string[] | undefined;
  /** How many bytes they were told to expect. */
  length: string | undefined;
  body: string;
};

const answer = (response: ServerResponse) => {
  response
    .writeHead(200, { "content-type": "application/json" })
    .end(JSON.stringify({ n: 5 }));
};

const ways = {
  ok: answer,
  hangs: () => {},
  "dies once": (response) => {
    way = "ok";
    response.destroy();
  },
  "dies in the middle once": (response) => {
    way = "ok";
    response.writeHead(200, { "content-length": "100" });
    response.write('{"n":');
    setTimeout(() => response.destroy(), 20);
  },
  redirects: (response) => {
    response.writeHead(302, { location: "/other" }).end();
  },
  "is another server": (response) => {
    response.writeHead(421).end();
  },
} satisfies { [name: string]: (response: ServerResponse) => void };

let hits: Hit[] = [];
let way: keyof typeof ways = "ok";

const react = async (request: IncomingMessage, response: ServerResponse) => {
  const body = (await request.toArray()).join("");

  hits.push({
    url: request.url,
    auth: request.headers.authorization,
    key: request.headers["idempotency-key"],
    length: request.headers["content-length"],
    body,
  });

  server.emit("hit", request);
  ways[way](response);
};

const server = createServer((request, response) => {
  react(request, response).catch((error: unknown) => {
    response.destroy(
      new Error("The company of this test broke.", { cause: error }),
    );
  });
});

const connect = (port: number, timeout: Duration) =>
  dial({
    url: `http://localhost:${port}`,
    auth: bearer("s3"),
    timeout,
    calls: {
      get: call("GET /x/:id", {
        input: z.object({ q: z.string().optional() }),
        output: z.object({ n: z.number() }),
      }),
      add: call("POST /add", { output: z.object({ n: z.number() }) }),
      note: call("POST /note", {
        input: z.object({ text: z.string() }),
        output: z.object({ n: z.number() }),
      }),
      pay: call("POST /pay", {
        input: z.object({ n: z.number() }),
        output: z.object({ n: z.number() }),
        key: "required",
      }),
    },
  });

let api: ReturnType<typeof connect>;
let hasty: ReturnType<typeof connect>;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server.listen(0, resolve);
  });

  const address = server.address();

  if (address === null || typeof address === "string") {
    throw new Error("The server has no port.");
  }

  // Only the one that is about time is in a hurry, as this machine may be busy.
  api = connect(address.port, "10s");
  hasty = connect(address.port, "150ms");
});

beforeEach(() => {
  hits = [];
  way = "ok";
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

test("over a real socket: address, secret, key and body", async () => {
  expect(await api.get({ id: "a b", q: "ü&" })).toEqual({
    status: "ok",
    data: { n: 5 },
  });
  await api.pay({ n: 2 }, { key: "job-1" });
  await api.get({ id: "c", q: undefined });

  // Bun would send an empty question mark, as in `/x/c?`, and Node leaves it out. Dial never writes one.
  expect(hits).toEqual([
    {
      url: "/x/a%20b?q=%C3%BC%26",
      auth: "Bearer s3",
      key: undefined,
      length: undefined,
      body: "",
    },
    {
      url: "/pay",
      auth: "Bearer s3",
      key: "job-1",
      length: "7",
      body: '{"n":2}',
    },
    {
      url: "/x/c",
      auth: "Bearer s3",
      key: undefined,
      length: undefined,
      body: "",
    },
  ]);
});

test("over a real socket: a cut line", async () => {
  way = "dies once";
  expect((await api.pay({ n: 2 }, { key: "k" })).status).toBe("ok");
  expect(hits.map(({ key }) => key)).toEqual(["k", "k"]);
});

test("over a real socket: a line that is cut in the middle of an answer", async () => {
  way = "dies in the middle once";
  expect(await api.get({ id: "1" })).toEqual({ status: "ok", data: { n: 5 } });
  expect(hits).toHaveLength(2);
});

test("over a real socket: a cut line never sends a write without a key again", async () => {
  way = "dies once";
  expect(await api.add()).toEqual({
    status: "unavailable",
    because: "offline",
    again: { in: "1m" },
  });
  expect(hits).toHaveLength(1);
});

test("over a real socket: `fetch` does not send a write without a key again either", async () => {
  // By its standard, `fetch` asks a second time after a 421, if it still has the body.
  way = "is another server";
  await expect(api.note({ text: "ü€" })).rejects.toThrow("answered 421");
  await expect(api.add()).rejects.toThrow("answered 421");

  expect(hits.map(({ url, length, body }) => [url, length, body])).toEqual([
    ["/note", "16", '{"text":"ü€"}'],
    ["/add", "0", ""],
  ]);
});

test("over a real socket: silence", async () => {
  way = "hangs";
  expect(await hasty.get({ id: "1" })).toMatchObject({
    status: "unavailable",
    because: "too slow",
  });
  expect(hits).toHaveLength(3);
});

test("over a real socket: giving up while they think", async () => {
  way = "hangs";

  const reason = new Error("the user left");

  // One that would be tried again, and one that would not.
  for (const ask of [
    (signal: AbortSignal) => api.get({ id: "1" }, { signal }),
    (signal: AbortSignal) => api.add({}, { signal }),
  ]) {
    const stop = new AbortController();
    const hit: Promise<unknown[]> = once(server, "hit");
    const waiting = ask(stop.signal);

    const [request] = await hit;
    const from = performance.now();

    stop.abort(reason);

    await expect(waiting).rejects.toBe(reason);
    expect(performance.now() - from).toBeLessThan(100);
    // They hear that nobody listens any more.
    await vi.waitFor(() => expect(request).toHaveProperty("destroyed", true));
  }

  expect(hits).toHaveLength(2);
});

test("over a real socket: a redirect", async () => {
  way = "redirects";
  await expect(api.get({ id: "1" })).rejects.toThrow("another address");
  expect(hits).toHaveLength(1);
});
