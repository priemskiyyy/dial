---
title: Answers
description: "Everything a call can answer, everything it throws, and what to do with each."
---

# Answers

There is one rule. **What somebody can act on is an answer. What nobody can act on is thrown.**

An account without money is an answer, because your code can tell somebody. A wrong secret is thrown, because no code can repair it while it runs.

## What comes back

| Status          | When                                                          | What is in it                                               |
| --------------- | ------------------------------------------------------------- | ----------------------------------------------------------- |
| `"ok"`          | any 2xx without a name of yours                               | `data`, checked by `output`                                 |
| a name of yours | the status that you gave this name                            | `data`, where you [described](#what-comes-with-a-name) them |
| `"unavailable"` | they did not answer, or not now, after every try that is safe | `because` and `again.in`                                    |

| `because`    | What happened                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------- |
| `"offline"`  | no line, or it was cut                                                                            |
| `"too slow"` | no answer within `timeout`, or they said 408, or 409 to a [second try](./trying-again.md#the-key) |
| `"too busy"` | they said 429                                                                                     |
| `"broken"`   | they said 5xx                                                                                     |

`again.in` is a duration like `"60s"`. It is what they asked for in `Retry-After`, and one minute if they asked for nothing. Many job queues take it as it is, and for everything else the package `ms` makes a number of it.

After a write, `"unavailable"` does **not** mean that nothing happened. The line may have been cut behind the order. Ask again with the same key.

The same goes for `"changed"`, which is thrown, when the message names no status. They said 2xx, so they **did** it, and only their answer could not be read. Repair `output`, and ask again with the same key. A write without a key has to be looked up there.

A name of yours comes first. With `errors: { 503: "closed at night" }`, a 503 is that answer, and is not tried again. A 2xx may have one too, such as `202: "queued"`. It says that they did it, and the tools for tests count it so.

## What comes with a name

Most names say enough. Where your code needs more, an object describes the `data` as well:

```ts
// src/shop.ts
import { call, dial } from "@priemskiyyy/dial";
import { z } from "zod";

export const shop = dial({
  url: "https://api.shop.test/v1",
  calls: {
    order: call("POST /orders", {
      input: z.object({ item: z.string() }),
      output: z.object({ id: z.string() }),
      errors: {
        402: { name: "no money", data: z.object({ missing: z.number() }) },
        409: "sold out",
      },
      key: "required",
    }),
  },
});
```

```ts
import { shop } from "src/shop";
import { match } from "ts-pattern";

const answer = await shop.order({ item: "chair" }, { key: "job-1" });

const text = match(answer)
  .with({ status: "ok" }, ({ data }) => `ordered as ${data.id}`)
  .with({ status: "no money" }, ({ data }) => `${data.missing} cents short`)
  .with({ status: "sold out" }, () => "nobody has one")
  .with({ status: "unavailable" }, ({ again }) => `ask again in ${again.in}`)
  .exhaustive();

console.log(text);
```

**These data are checked like `output`, and thrown as `"changed"` when they do not fit.** The message says the status, as in `api.shop.test: order answered 402 in another shape: missing: ...`. A 4xx there means that they refused it, and nothing was done. When an earlier try was lost, nobody knows that, and the message ends with `An earlier try may have done it.`

Companies describe their errors worse than anything else, and sometimes a proxy in front of them answers with a page for people. So describe only the field that your code reads. If you can live without it, take nothing as well, and you always get at least the name:

```ts
import { z } from "zod";

const NoMoney = {
  name: "no money",
  data: z.object({ missing: z.number().optional() }).nullable(),
} as const;

export const errors = { 402: NoMoney, 409: "sold out" } as const;
```

- `.optional()` is for a field that is not always there. `.nullable()` is for a body that is empty or no JSON: `data` is then `null`.
- Errors that several calls share need `as const`, or TypeScript forgets their names.
- Where a name alone is enough, write only the name. Nobody reads their text then, so nothing in it can break.
- Two statuses may have one name, each with data of its own. The answer is one or the other.

## In a job

A call that costs money belongs in a job, as a job still knows its key after a restart. Each answer then has its place:

```ts
// src/orderItem.ts
import type { Duration } from "@priemskiyyy/dial";
import { shop } from "src/shop";
import { match } from "ts-pattern";

type Tools = {
  job: { id: string };
  later: (wait: Duration) => never;
  fail: (reason: string) => never;
};

export const orderItem = async (
  { item }: { item: string },
  { job, later, fail }: Tools,
) => {
  const answer = await shop.order({ item }, { key: job.id });

  match(answer)
    .with({ status: "ok" }, ({ data }) => console.log(`ordered as ${data.id}`))
    .with({ status: "no money" }, ({ data }) =>
      fail(`${data.missing} cents short`),
    )
    .with({ status: "sold out" }, () => fail("nobody has one"))
    .with({ status: "unavailable" }, ({ again }) => later(again.in))
    .exhaustive();
};
```

- **`key: job.id`** is the same in every try, so whatever happens in between, they do it once. If your queue counts its jobs, [put a name in front](./trying-again.md#the-key).
- **`later`** puts the job back for as long as they asked for.
- **`fail`** ends it, as asking again would not help. Somebody has to look.
- **What is thrown** ends the try like any other error. To try again is safe, because the key is the same.

These are the tools that Relay, the job queue of the same family, gives to each handler. There you need no `Tools`, and its ids are good keys as they are.

## What stands in the headers

Some answers have their best part in a header, such as the address of an upload in `location`. Describe it beside `output`:

```ts
import { call, dial } from "@priemskiyyy/dial";
import { fake } from "@priemskiyyy/dial/testing";
import { z } from "zod";

const files = dial({
  url: "https://api.files.test",
  calls: {
    open: call("POST /uploads", {
      input: z.object({ name: z.string() }),
      output: z.null(),
      headers: z.object({
        location: z.url(),
        "x-parts": z
          .string()
          .regex(/^\d+$/)
          .transform((text) => Number.parseInt(text, 10))
          .optional(),
      }),
    }),
  },
});

const { api } = fake(files, {
  open: () => ({
    status: "ok",
    data: null,
    headers: { location: "https://api.files.test/1", "x-parts": "3" },
  }),
});

const opened = await api.open({ name: "photo.jpg" });

if (opened.status === "ok") {
  console.log(opened.headers.location, opened.headers["x-parts"]);
}
```

- Their names are in lower case, and what comes is a text. Another name does not compile.
- One that is missing or looks different is thrown as `"changed"`, and the message says that it was a header. Write `.optional()` for one that does not always come.
- **The schema gets every header of the answer.** So a strict object refuses each of them, as there is always a `date`. `z.object` and `v.object` keep only what you wrote. `type` of ArkType keeps all of them, unless it says `"+": "delete"`.
- One that came more than once, as `set-cookie` may, is one text with commas in between. For a number, say what it looks like before you make one of it, or `Number.parseInt` makes 3 out of `"3, 4"`.
- A `location` may be a path, such as `/uploads/1`. Then describe it as `z.string()`, and `new URL(location, "https://api.files.test")` makes an address of it.
- A call that describes none has no `headers` in its answer. Neither has any other answer than `"ok"`, nor the pages of `.all()`. They are looked at on each of these pages all the same, so `.optional()` is for one that only the first page has.

An address in `location` often lets in whoever has it. Do not log it. Valibot repeats a value that it refuses, and so the error does as well. Give it words of your own there: `v.url("no address")`.

## What is thrown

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
      output: z.object({ id: z.string() }),
      errors: { 404: "not found" },
    }),
  },
});
```

```ts
import { DialError } from "@priemskiyyy/dial";
import { prints } from "src/prints";

try {
  await prints.get({ print: "print-1" });
} catch (error) {
  if (error instanceof DialError && error.because === "refused") {
    console.error("The secret of the printer is wrong.", error.message);
  }

  throw error;
}
```

You rarely need this. Let it fly to wherever your server reports its errors, and look at the message there.

| `because`       | What to do                                                                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `"refused"`     | Change the secret. 403 may also mean that this secret may not do that                                                                                            |
| `"changed"`     | Read the message: it says which field was different. They changed something, or `output` was never right                                                         |
| `"wrong input"` | A mistake of the caller. Nothing was sent                                                                                                                        |
| `"unexpected"`  | A status that nobody named. If it can happen on an ordinary day, give it a name in `errors`. Behind a try that failed, the message says that a write may be done |

Four things are thrown as they are, because they are not about the company:

- the reason of a `signal` that you aborted,
- an error of your own `auth`,
- an error of your function that finds the next page,
- a schema that itself breaks.

The message names the company, the call and the field, as in `api.prints.test: get answered in another shape`. What is wrong with the field is told by your schema, in its own words. Zod 4 and ArkType name what they expected. Valibot repeats what it received, and Zod 3 does for an `enum`, so there the value stands in the message.

## Give the types a name

Most code needs none, as everything is inferred. Where you want one, keep the calls in a variable of their own:

```ts
import { bearer, call, dial } from "@priemskiyyy/dial";
import type { Answer, CallInput } from "@priemskiyyy/dial";
import type { FakeAnswers } from "@priemskiyyy/dial/testing";
import { env } from "src/env";
import { z } from "zod";

const Print = z.object({ id: z.string() });

export const calls = {
  get: call("GET /prints/:print", {
    output: Print,
    errors: { 404: "not found" },
  }),
};

export const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  calls,
});

export type Got = Answer<typeof calls.get>;
export type Wanted = CallInput<typeof calls.get>;

/** For a helper of your tests: `fake(prints, { ...usual, ...answers })`. */
export const usual: FakeAnswers<typeof calls> = {
  get: ({ print }) => ({ id: print }),
};
```

## Which errors to name

Name what your code would treat in another way. For most calls that are one or two: 404 for a read, 402 or 409 or 422 for a write.

Do not name everything "to be safe". Every name is a case that each caller has to handle, for as long as this code lives.
