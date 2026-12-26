---
title: Effect
description: "The same calls as effects: tagged errors, defects, and an interruption that stops the request."
---

# Effect

`@priemskiyyy/dial-effect` gives you the same calls as [effects](https://effect.website). It was checked with Effect 4.2.1.

```ts
// src/prints.ts
import { bearer, call, dial } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

export const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  calls: {
    get: call("GET /prints/:print", {
      output: z.object({ id: z.string(), state: z.string() }),
      errors: { 404: "not found" },
    }),
  },
});
```

```ts
import { forEffect } from "@priemskiyyy/dial-effect";
import { Effect } from "effect";
import { prints } from "src/prints";

const printer = forEffect(prints);

const program = Effect.gen(function* () {
  const print = yield* printer.get({ print: "print-1" });

  return print.state;
}).pipe(
  Effect.catchTags({
    "not found": () => Effect.succeed("GONE"),
    unavailable: ({ because }) => Effect.succeed(`later, ${because}`),
  }),
);

console.log(await Effect.runPromise(program));
```

| In Dial                           | In Effect                                           |
| --------------------------------- | --------------------------------------------------- |
| `{ status: "ok", data }`          | the value is `data`                                 |
| `{ status: "ok", data, headers }` | the value is `{ data, headers }`                    |
| `{ status: "not found" }`         | the error `{ _tag: "not found" }`                   |
| `{ status: "no money", data }`    | the error `{ _tag: "no money", data }`              |
| `unavailable`                     | the error `{ _tag: "unavailable", because, again }` |
| a `DialError`                     | a defect. It is not in the type of the errors       |
| a `signal` of your own, aborted   | the effect is interrupted                           |

**Interrupting the fiber stops the request**, on the line and between two tries. So `Effect.timeout`, `Effect.race` and a scope that closes do what you expect.

**An effect sends when it runs, and again when it runs again.** It also reads its input then, so do not change an object that you gave to it. So never put `Effect.retry` around a write without a key: Dial sent it once, and that would send it again. A read, or a write with its key, was tried three times already when you see `unavailable`. `Effect.retry` is safe there, and adds little with a short schedule.

## In tests

[`fake`, `attack` and `stress`](./testing.md) give you an API like the real one, and `forEffect` takes it. So let your code take the API as well:

```ts
import { call, dial } from "@priemskiyyy/dial";
import { forEffect } from "@priemskiyyy/dial-effect";
import { attack } from "@priemskiyyy/dial/testing";
import { Effect } from "effect";
import { expect, test } from "vitest";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  calls: {
    order: call("POST /prints", {
      input: z.object({ quote: z.string() }),
      output: z.object({ id: z.string() }),
      errors: { 402: "no money" },
      key: "required",
    }),
  },
});

const orderPrint = (api: typeof prints, job: { id: string; quote: string }) =>
  forEffect(api)
    .order({ quote: job.quote }, { key: job.id })
    .pipe(
      Effect.retry({ times: 1 }),
      Effect.map(({ id }) => id),
      Effect.catchTags({
        "no money": () => Effect.succeed("no money"),
        unavailable: ({ again }) => Effect.succeed(`later, in ${again.in}`),
      }),
    );

test("whatever goes wrong, one job is one print at most", async () => {
  const { stories } = await attack(prints, {
    answers: () => ({ order: () => ({ id: "print-1" }) }),
    act: (api) =>
      Effect.runPromise(orderPrint(api, { id: "job-1", quote: "Hi" })),
    check: ({ done }) => {
      expect(done.length).toBeLessThan(2);
    },
  });

  expect(stories).toBeGreaterThan(10);
});
```

**Make the key outside of everything that is repeated.** `Effect.retry` runs the same effect again, with the key that it was given. But a `crypto.randomUUID()` inside of an `Effect.gen` that is retried makes a new key each time, and that is a new order. `attack` finds it.

## Pages

`.all()` is not in there, as Effect can make a stream of the real one:

```ts
import { call, dial, pages } from "@priemskiyyy/dial";
import { Effect, Stream } from "effect";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  auth: (headers) => headers.set("authorization", "Bearer secret"),
  calls: {
    list: pages(
      call("GET /prints", {
        output: z.object({
          prints: z.array(z.object({ id: z.string() })),
          next: z.string().nullable(),
        }),
      }),
      ({ next }) => next,
    ),
  },
});

const all = Stream.unwrap(
  Effect.gen(function* () {
    // Whoever interrupts the stream stops the request as well.
    const { signal } = yield* Effect.acquireRelease(
      Effect.sync(() => new AbortController()),
      (stop) => Effect.sync(() => stop.abort()),
    );

    return Stream.fromAsyncIterable(
      prints.list.all({}, { signal }),
      (error) => new Error("The list stopped in the middle.", { cause: error }),
    );
  }),
).pipe(Stream.flatMap(({ prints: page }) => Stream.fromIterable(page)));

console.log(await Effect.runPromise(Stream.runCollect(all)));
```

It asks for the next page only when somebody wants it, and every run begins at the first page.
