import { createServer } from "node:http";
import { bearer, call, dial, DialError, pages } from "@priemskiyyy/dial";
import type { Answer } from "@priemskiyyy/dial";
import { attack, fake, stress } from "@priemskiyyy/dial/testing";
import { forEffect } from "@priemskiyyy/dial-effect";
import { Effect } from "effect";
import { z } from "zod";

// An app that uses the packed packages against a server of its own. scripts/verify-packages.mjs compiles and runs it.

const Print = z.object({ id: z.string(), next: z.string().nullable() });

const get = call("GET /prints/:print", {
  output: Print,
  errors: { 404: "not found" },
});

const server = createServer((request, response) => {
  if (request.headers.authorization !== "Bearer secret") {
    response.writeHead(401).end();

    return;
  }

  if (request.url === "/v1/prints/none") {
    response.writeHead(404).end();

    return;
  }

  const next = request.url === "/v1/prints" ? "?page=2" : null;

  response.end(JSON.stringify({ id: request.url, next }));
});

await new Promise<void>((resolve) => {
  server.listen(0, "127.0.0.1", resolve);
});

const address = server.address();

if (address === null || typeof address === "string") {
  throw new Error("The server has no port.");
}

const open = (secret: string) =>
  dial({
    url: `http://127.0.0.1:${address.port}/v1`,
    auth: bearer(secret),
    calls: {
      prints: {
        get,
        list: pages(call("GET /prints", { output: Print }), ({ next }) => next),
      },
    },
  });

const { prints } = open("secret");
const said: string[] = [];

const one: Answer<typeof get> = await prints.get({ print: "1" });
const none = await prints.get({ print: "none" });

said.push(one.status, none.status);

for await (const { id } of prints.list.all()) {
  said.push(id);
}

try {
  await open("wrong").prints.get({ print: "1" });
} catch (error) {
  said.push(error instanceof DialError ? error.because : "another error");
}

const { api, sent } = fake(open("secret"), {
  prints: { get: () => ({ status: "not found" }) },
});

said.push((await api.prints.get({ print: "2" })).status);
said.push(sent.map(({ call: name }) => name).join());

const { stories } = await attack(open("secret"), {
  answers: () => ({ prints: { get: () => ({ status: "not found" }) } }),
  act: async ({ prints }) => prints.get({ print: "2" }),
  check: () => {},
});

said.push(`${stories} stories`);

said.push(
  await Effect.runPromise(
    forEffect(open("secret"))
      .prints.get({ print: "none" })
      .pipe(
        Effect.map(({ id }) => id),
        Effect.catchTags({
          "not found": () => Effect.succeed("no effect"),
          unavailable: ({ again }) => Effect.succeed(again.in),
        }),
      ),
  ),
);

server.close();

// Nothing else keeps this process alive, so a call that nobody answers has to do it.
const { answers } = await stress(open("secret"), {
  answers: () => ({ prints: { get: () => ({ status: "not found" }) } }),
  troubles: { "too slow": 1, broken: 0, offline: 0, "too busy": 0 },
  client: { timeout: "100ms", tries: 1 },
  times: 1,
  act: async ({ prints }) => prints.get({ print: "3" }),
}).run();

said.push(JSON.stringify(answers));
console.log(said.join(" | "));
