# Dial

**Call another company's API, typed and safe.** You write down the few calls you use. Dial checks the answers, tries again where that is safe, and says plainly what happened. For servers.

- **Nothing that costs money happens twice.** Reading is tried again. A `POST` or a `PATCH` only with a key.
- **Every answer has to be handled**, or your `match` does not compile.
- **An answer in another shape is an error at once**, and never an `undefined` somewhere later.
- **The secret goes only to the company it belongs to.**
- **No dependency.** Zod, Valibot, ArkType, Effect and everything else that speaks [Standard Schema](https://standardschema.dev) fits.

Nothing has been published yet. [Getting started](docs/getting-started.md) has what to install, and how `src/prints` becomes the name of a file.

## Say whom you call

```ts
// src/prints.ts
import { bearer, call, dial, pages } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const Print = z.object({
  id: z.string(),
  state: z.enum(["PRINTING", "SENT"]),
});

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
        input: z.object({ state: z.enum(["PRINTING", "SENT"]).optional() }),
        output: z.object({
          prints: z.array(Print),
          next: z.string().nullable(),
        }),
      }),
      ({ next }) => next,
    ),
    order: call("POST /prints", {
      input: z.object({
        quote: z.string(),
        address: z.object({ street: z.string(), city: z.string() }),
      }),
      output: Print,
      errors: { 402: "no money", 422: "wrong address" },
      key: "required",
    }),
  },
});
```

## Call them

```ts
import { prints } from "src/prints";
import { match } from "ts-pattern";

const answer = await prints.get({ print: "print-1" });

const text = match(answer)
  .with({ status: "ok" }, ({ data }) => `it is ${data.state}`)
  .with({ status: "not found" }, () => "nobody knows this print")
  .with({ status: "unavailable" }, ({ again }) => `ask again in ${again.in}`)
  .exhaustive();

console.log(text);
```

Names in the path and the fields of `input` are one object. For a `GET` the fields go into the address, for everything else into the body, as JSON or with `body: "form"` as a form.

Where a name says too little, describe [what comes with it](docs/answers.md#what-comes-with-a-name): `402: { name: "no money", data: z.object({ missing: z.number() }) }`.

Forget an answer, and it does not compile:

```ts expect-error=TS2349
import { prints } from "src/prints";
import { match } from "ts-pattern";

const answer = await prints.get({ print: "print-1" });

match(answer)
  .with({ status: "ok" }, ({ data }) => data.state)
  .with({ status: "unavailable" }, ({ again }) => again.in)
  .exhaustive();
```

## What comes back

| What happens there                                                                                  | What you get                                              |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| all is well                                                                                         | `{ status: "ok", data }`                                  |
| a status that you named, such as 404                                                                | `{ status: "not found" }`                                 |
| no line, too slow, 5xx, 408 or 429, or 409 to a second try with a key, after every try that is safe | `{ status: "unavailable", because, again: { in: "1m" } }` |

`because` is `"offline"`, `"too slow"`, `"too busy"` or `"broken"`.

What nobody can act on while the program runs is thrown as a `DialError`:

| `because`       | When                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------ |
| `"refused"`     | 401 or 403: the secret is wrong                                                            |
| `"changed"`     | they answered in another shape, or not in JSON                                             |
| `"wrong input"` | the input does not fit its schema. Nothing was sent                                        |
| `"unexpected"`  | a status that nobody named, a redirect, a next page at another company or one that is away |

[Answers](docs/answers.md) says what to do with each, and [how that looks in a job](docs/answers.md#in-a-job).

[Real companies](docs/companies.md) shows Stripe, Twilio, GitHub, Google and Slack.

## Order, and pay once

```ts
import { prints } from "src/prints";

const job = { id: "job-17" };

const answer = await prints.order(
  {
    quote: "Less, but better.",
    address: { street: "Torstr. 1", city: "Berlin" },
  },
  { key: job.id },
);

console.log(answer.status);
```

`key: "required"` says that doing it twice would cost something. Every caller then has to name the intention, and the company does it once, however often it is asked. Dial sends the key as `Idempotency-Key` in every try. A `POST` or a `PATCH` without a key is sent once, and Dial never sends it again. `PUT` and `DELETE` are, as doing them twice is the same as once.

[Trying again](docs/trying-again.md) has the waits, the limit and the timeout.

## Go through pages

```ts
import { prints } from "src/prints";

for await (const page of prints.list.all({ state: "SENT" })) {
  console.log(page.prints.map(({ id }) => id));
}
```

## Test without a network

```ts
import { fake } from "@priemskiyyy/dial/testing";
import { prints } from "src/prints";
import { expect, test } from "vitest";

test("orders once for each job", async () => {
  const { api, sent } = fake(prints, {
    order: ({ quote }) =>
      quote === ""
        ? { status: "wrong address" }
        : { id: "1", state: "PRINTING" },
  });

  const address = { street: "Torstr. 1", city: "Berlin" };
  const answer = await api.order({ quote: "Hi", address }, { key: "job-1" });

  expect(answer).toEqual({
    status: "ok",
    data: { id: "1", state: "PRINTING" },
  });
  expect(sent.map(({ call, key }) => [call, key])).toEqual([
    ["order", "job-1"],
  ]);
});
```

A fake answers only what the real company could. Another shape does not compile, and throws too. So does a call that nobody described.

`attack` goes further. It plays your code again and again, each time with other trouble: every answer that you named, a company that is away for each of the four reasons, and an answer that got lost behind the work. When your `check` fails, the test shows the shortest story that leads there. Code that needs several companies gets all of them: `attack({ payments, mail }, ...)`.

`stress` runs it many times at once, with the real client and a company that is broken, busy or slow now and then. The command `dial-stress`, from `@priemskiyyy/dial-cli`, does it over a real socket on your machine. Both are in [Testing](./docs/testing.md).

## With Effect

```ts
import { forEffect } from "@priemskiyyy/dial-effect";
import { Effect } from "effect";
import { prints } from "src/prints";

const state = forEffect(prints)
  .get({ print: "print-1" })
  .pipe(
    Effect.map((print) => print.state),
    Effect.catchTag("not found", () => Effect.succeed("GONE" as const)),
    Effect.orDie,
  );

console.log(await Effect.runPromise(state));
```

## What it does not do

- `limit` counts in one process. Two servers with a limit of 100 may ask 200 times. On Cloudflare Workers it [cannot be shared between visitors](docs/trying-again.md#the-limit).
- The input of a `GET`, and of a form, takes texts, numbers, booleans and lists of them, but no objects. Write `"metadata[order]"` as the name of a field.
- A body is JSON or a form, and an answer is JSON. No files.
- `.all()` throws when a page in the middle is away. To go on from there, [save the place](docs/pages.md#go-on-where-you-stopped), or [ask page by page](docs/pages.md#in-a-job-ask-page-by-page).
- An `"unexpected"` answer stands in the message of its error, up to 200 characters. What your schema says about a wrong field does as well, and Valibot and Zod 3 may repeat the value. Both may hold personal data, so think before you log them.
- Nothing for the browser, no OpenAPI, no cache, no GraphQL.

## Packages

| Package                                       | What                                                              |
| --------------------------------------------- | ----------------------------------------------------------------- |
| [`@priemskiyyy/dial`](packages/core)          | `dial`, `call`, `pages`, `bearer`, 5.3 KB minified and compressed |
| `@priemskiyyy/dial/testing`                   | `fake`, `attack` and `stress`                                     |
| [`@priemskiyyy/dial-effect`](packages/effect) | `forEffect`                                                       |
| [`@priemskiyyy/dial-cli`](packages/cli)       | the command `dial-stress`                                         |

## More

[What was checked](docs/verification.md) says what was run, and what was not. An agent finds a short skill in `agent/SKILL.md` of the package.

See [CONTRIBUTING.md](CONTRIBUTING.md) to run `pnpm check`, and [SECURITY.md](SECURITY.md) to report a problem in private.

## License

[MIT](LICENSE)
