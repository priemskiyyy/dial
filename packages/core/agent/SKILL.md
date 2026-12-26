---
name: dial
description: Call another company's API from a server with Dial (@priemskiyyy/dial). Use when writing, changing or reviewing code that imports from @priemskiyyy/dial, or when a server has to call a third-party HTTP API and the project has Dial.
---

# Dial

Dial makes typed, safe calls to the APIs of other companies, from servers. You describe the few calls that you use, and it checks the answers, tries again where that is safe, and answers with a union that has to be handled completely.

This skill ships inside the package, so it describes the version that is installed.

## How to work

1. **Read their documentation, not your memory.** For each call you need the route, the shape of what goes in and comes back, the errors that somebody can act on, and whether doing it twice costs something. If you cannot see it, ask. Do not guess a field.
2. **Describe only what is used**, in one file for each company.
3. **Handle every answer** with `match(...).exhaustive()` or a `switch` that the compiler checks.
4. **Test with `fake`**, never with a mock of `fetch`.
5. **Compile.** The error messages are sentences and say what to write instead.

## Describe

```ts
// src/prints.ts
import { bearer, call, dial, pages } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const Print = z.object({ id: z.string(), state: z.string() });

export const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  limit: { times: 100, per: "1m" },
  calls: {
    get: call("GET /prints/:print", {
      output: Print,
      errors: { 404: "not found" },
    }),
    list: pages(
      call("GET /prints", {
        output: z.object({
          prints: z.array(Print),
          next: z.string().nullable(),
        }),
      }),
      ({ next }) => next,
    ),
    order: call("POST /prints", {
      input: z.object({ address: z.object({ street: z.string() }) }),
      output: Print,
      errors: { 402: "no money" },
      key: "required",
    }),
  },
});
```

- Names in the path (`:print`) are not in `input`. Both together are one object for the caller. A colon right behind a letter is only a colon, as in `/messages:send`.
- `errors` is written out right there, status by status. Name only what the code treats in another way. Where the code needs more than the name, write `402: { name: "no money", data: z.object({ missing: z.number() }) }`, and the answer has `data`. They are checked, and thrown as `"changed"` when they do not fit, so describe only the field that is read. `.nullable()` on the object takes a body that is empty or no JSON as well. Errors that several calls share need `as const`.
- `key: "required"` on every `POST` and `PATCH` that costs money or sends something to a person. Without it a write is sent once and never tried again, and that is right for everything the company cannot recognise.
- `auth` gets the headers. `bearer` is the only helper. Everything else is `(headers) => headers.set("x-api-key", secret)`. It may be `async`, for a token that runs out: keep the token until then, let all callers wait for one fetch, and `return` an `unavailable` of the token server as it is.
- An answer without a body is `z.null()`. Where the answer has something in a header, describe it beside `output`: `headers: z.object({ location: z.url() })`, with names in lower case, and no strict object, as it gets every header. The `"ok"` then has `headers` beside `data`.
- On Cloudflare Workers, a `dial()` that visitors share has no `limit`. With one, the runtime ends whoever waits. Inside of one request it works.
- Name the 404 of every `DELETE`, and take it for done: when the line is cut behind a removal that worked, the second try hears 404.
- Name a 409 where it can mean something else than "your first try still runs". Behind a try of its own with a key, Dial takes one without a name for that.
- A company that takes no JSON gets `body: "form"`. A form and the address of a `GET` are flat: write `"metadata[order]"` as the name of the field. A list is its field once for each value.
- `pages(call, (page, headers) => ...)` finds the next page in the data or in the headers, and says `null` on the last one. Where a page names only a place, change the third argument, which is the address of this page: `address.searchParams.set("cursor", page.cursor); return address.href;`. A text such as `?cursor=abc` drops the filter.

## Call

```ts
import { prints } from "src/prints";
import { match } from "ts-pattern";

const job = { id: "job-1" };

const text = match(
  await prints.order({ address: { street: "Torstr. 1" } }, { key: job.id }),
)
  .with({ status: "ok" }, ({ data }) => data.id)
  .with({ status: "no money" }, () => "our account is empty")
  .with({ status: "unavailable" }, ({ again }) => `later, in ${again.in}`)
  .exhaustive();

console.log(text);

for await (const page of prints.list.all()) {
  console.log(page.prints.length);
}
```

- **A date in an answer is a text.** Read it with `z.iso.datetime({ offset: true }).transform((text) => new Date(text))`. `z.date()` always throws, and `z.coerce.date()` makes 1970 out of a `null`.
- **The key names the intention**: the id of a job or an order, which is still the same after a restart. Never `randomUUID()` at the call. Two calls of one job take two keys, `${job.id}-order` and `${job.id}-letter`. Where the id is a number that a database counts, put the name of the app in front, as every other database counts from 1 as well. After a refusal, another input takes a new key.
- With Effect, `forEffect(prints)` from `@priemskiyyy/dial-effect` gives the same calls as effects. Make the key outside of what `Effect.retry` repeats.
- `unavailable` comes after every try that is safe. Do not write a loop around it. Hand `again.in` to a job queue, or tell the user.
- After a write, `unavailable` may still mean that it was done. Ask again with the same key.
- `"changed"` after a write means that they did it, and that only the answer could not be read. When the message names a 4xx, such as 402, they refused it, unless it ends with "An earlier try may have done it."
- Do not catch a `DialError`. It says that a person has to do something: the secret is wrong, their shape changed, the input is wrong. Let it reach the error reporting.

## Test

```ts
import { fake } from "@priemskiyyy/dial/testing";
import { prints } from "src/prints";
import { expect, test } from "vitest";

test("an order without money", async () => {
  const { api, sent } = fake(prints, {
    order: () => ({ status: "no money" }),
  });

  const input = { address: { street: "Torstr. 1" } };

  expect(await api.order(input, { key: "job-1" })).toEqual({
    status: "no money",
  });
  expect(sent).toEqual([{ call: "order", input, key: "job-1" }]);
});
```

The code under test takes the API as an argument. A call that the fake does not describe throws, so describe the ones that are used.

Test every write that costs something with `attack`. It plays your code with every trouble that the description allows, and `done` is what the company really did.

```ts
import { attack } from "@priemskiyyy/dial/testing";
import { prints } from "src/prints";
import { expect, test } from "vitest";

const input = { address: { street: "Torstr. 1" } };

test("whatever goes wrong, it is ordered once at most", async () => {
  await attack(prints, {
    answers: () => ({ order: () => ({ id: "print-1", state: "PRINTING" }) }),
    act: (api) => api.order(input, { key: "job-1" }),
    check: ({ done }) => {
      expect(done.length).toBeLessThan(2);
    },
  });
});
```

A name that comes with `data` needs a sample, as the company would send it: `samples: { order: { "no money": { missing: 3 } } }`. Where two statuses have one name and other data, each is written under its status: `samples: { order: { 402: { missing: 3 } } }`.

Code that needs several companies gets all of them: `attack({ prints, mail }, { answers: () => ({ prints: {...}, mail: {...} }), ... })`. `fake` and `stress` take the same.

`stress` from the same import runs the code many times at once, with the real client. Use it for code that has its own queue, lock or counter. `stress(prints, { answers, act, check, times, atOnce }).run()` gives a report, whose `problems` have to be empty. Each says the `run` that had it, and the same `seed` brings that run the same trouble again.

## Do not

- use it in a browser or an app. A secret has no place there.
- wrap the answer into a type of your own. The union is the interface.
- cast with `as`, or silence the compiler. A name that does not exist in the union cannot come back.
- call a real company in a test.
- add a cache, a second retry or a check of the shape around it.

## Review

- Does each write that costs something have `key: "required"`, and does the key survive a restart?
- Is each name in `errors` one that some code really treats in another way?
- Does the secret come from the environment, and does nothing log it?
- Is every `match` exhaustive, without `otherwise`?
