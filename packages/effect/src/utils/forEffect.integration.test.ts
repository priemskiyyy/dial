import { once } from "node:events";
import { createServer } from "node:http";
import { Effect, Fiber } from "effect";
import { forEffect } from "src/index";
import { openPrints } from "src/utils/prints.fixture";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

// A real server on this machine that never answers.

const server = createServer((request) => {
  server.emit("hit", request);
});

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const open = () => {
  const address = server.address();

  if (address === null || typeof address === "string") {
    throw new Error("The server has no port.");
  }

  return forEffect(openPrints({ url: `http://127.0.0.1:${address.port}` }));
};

test("interrupting the fiber stops the request, and nothing is tried again", async () => {
  const hits: unknown[] = [];

  server.on("hit", (request: unknown) => hits.push(request));

  const hit = once(server, "hit");
  const fiber = Effect.runFork(open().prints.get({ print: "1" }));

  await hit;
  await Effect.runPromise(Fiber.interrupt(fiber));

  await vi.waitFor(() => expect(hits[0]).toHaveProperty("destroyed", true));
  // Longer than the wait before a second try.
  await new Promise((resolve) => {
    setTimeout(resolve, 300);
  });
  expect(hits).toHaveLength(1);
});

test("a race that is over stops the ones that lost", async () => {
  const hit: Promise<unknown[]> = once(server, "hit");

  const first = await Effect.runPromise(
    Effect.race(
      open().prints.get({ print: "1" }),
      Effect.promise(() => hit.then(() => "somebody else")),
    ),
  );

  const [request] = await hit;

  expect(first).toBe("somebody else");
  await vi.waitFor(() => expect(request).toHaveProperty("destroyed", true));
});
