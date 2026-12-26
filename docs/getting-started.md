---
title: Getting started
description: "From nothing to a call that is typed, handled and tested."
---

# Getting started

You need Node 22.18 or newer, or another server that has `fetch`, TypeScript 5.4 or newer, and a schema library. This guide uses Zod.

## Before you begin

Nothing has been published yet. Once it is, this installs everything that the guide uses:

```sh
npm install @priemskiyyy/dial zod ts-pattern
npm install --save-dev typescript vitest tsx @types/node
```

Your `package.json` says `"type": "module"`, as Dial has no CommonJS version.

The examples write `src/prints` for the file `src/prints.ts`. Write `./prints` instead, or teach that name to your tools. For TypeScript it stands in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "strict": true,
    "target": "es2022",
    "module": "preserve",
    "noEmit": true,
    "types": ["node"],
    "paths": { "src/*": ["./src/*"] }
  }
}
```

For Vitest it stands in `vitest.config.ts`. A test needs no real secret, so any word will do:

```ts
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { src: fileURLToPath(new URL("src", import.meta.url)) } },
  test: { env: { PRINTS_SECRET: "none" } },
});
```

The secret comes from the environment, and is looked at once, at the start:

```ts
// src/env.ts
import { z } from "zod";

const Env = z.object({ PRINTS_SECRET: z.string().min(1) });

export const env = Env.parse(process.env);
```

## 1. Look into their documentation

For each call that you need, find four things. Dial wants the same four.

| What                                       | Where it goes        |
| ------------------------------------------ | -------------------- |
| the method and the path                    | the route            |
| what goes in, and what comes back          | `input` and `output` |
| the errors that you can do something about | `errors`             |
| whether doing it twice costs something     | `key: "required"`    |

Describe only the calls that you use, and only the fields that you read. An answer with more in it is still a good one.

## 2. Say whom you call

```ts
// src/prints.ts
import { bearer, call, dial } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const Print = z.object({
  id: z.string(),
  state: z.enum(["PRINTING", "SENT"]),
});

export const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  calls: {
    prints: {
      get: call("GET /prints/:print", {
        output: Print,
        errors: { 404: "not found" },
      }),
      order: call("POST /prints", {
        input: z.object({
          address: z.object({ street: z.string(), city: z.string() }),
        }),
        output: Print,
        errors: { 402: "no money" },
        key: "required",
      }),
    },
  },
});
```

Groups are only there to read well: `prints.prints.get`. Put them as deep as you like, or leave them out.

A name for an error is a text of yours. Take what your colleagues would say, and not what the company calls it.

## 3. Handle every answer

```ts
// src/orderPrint.ts
import { prints } from "src/prints";
import { match } from "ts-pattern";

type Order = { id: string; street: string; city: string };

export const orderPrint = async ({ id, street, city }: Order) =>
  match(await prints.prints.order({ address: { street, city } }, { key: id }))
    .with({ status: "ok" }, ({ data }) => `ordered as ${data.id}`)
    .with({ status: "no money" }, () => "our account is empty")
    .with({ status: "unavailable" }, ({ again }) => `later, in ${again.in}`)
    .exhaustive();
```

[ts-pattern](https://github.com/gvergnaud/ts-pattern) is a good match here, and not required. A `switch` over `answer.status` works as well.

## 4. Test it without them

```ts
import { fake } from "@priemskiyyy/dial/testing";
import { prints } from "src/prints";
import { expect, test } from "vitest";

test("an order that cannot be paid", async () => {
  const { api, sent } = fake(prints, {
    prints: { order: () => ({ status: "no money" }) },
  });

  const answer = await api.prints.order(
    { address: { street: "Torstr. 1", city: "Berlin" } },
    { key: "order-1" },
  );

  expect(answer).toEqual({ status: "no money" });
  expect(sent).toHaveLength(1);
});
```

To hand the fake to code of yours, let that code take the API as an argument. [Testing](./testing.md) shows how.

## 5. Ask the real one once

No test tells you that the company does what its documentation says. Before you ship, make each call once by hand, with a secret for their test mode:

```ts
import { prints } from "src/prints";

console.log(await prints.prints.get({ print: "print-1" }));
```

As `src/ask.ts`, this runs it. `tsx` reads the `paths` above, which Node alone does not:

```sh
PRINTS_SECRET=... npx tsx src/ask.ts
```

A `DialError` with `changed` tells you what is different.
