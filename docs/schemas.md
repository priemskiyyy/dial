---
title: Schemas
description: "Zod, Valibot, ArkType, Effect and everything else that speaks Standard Schema."
---

# Schemas

`input` and `output` take any schema that speaks [Standard Schema](https://standardschema.dev). Dial depends on none of them, and you can mix them in one API.

```ts
import { call } from "@priemskiyyy/dial";
import { type } from "arktype";
import { Schema } from "effect";
import * as v from "valibot";
import { z } from "zod";

const calls = {
  zod: call("GET /a/:id", { output: z.object({ id: z.string() }) }),
  valibot: call("GET /b/:id", { output: v.object({ id: v.string() }) }),
  arktype: call("GET /c/:id", { output: type({ id: "string" }) }),
  effect: call("GET /d/:id", {
    output: Schema.toStandardSchemaV1(Schema.Struct({ id: Schema.String })),
  }),
};

console.log(Object.keys(calls));
```

| Library | Checked with      |
| ------- | ----------------- |
| Zod     | 3.25.76 and 4.6.7 |
| Valibot | 1.6.0             |
| ArkType | 3.0.11            |
| Effect  | 4.2.1             |

## What goes in, and what comes out

A schema may change what it reads. You write what it takes, and get what it gives.

```ts
import { bearer, call, dial } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  calls: {
    get: call("GET /prints/:print", {
      output: z
        .object({ id: z.string(), price: z.object({ amount: z.number() }) })
        .transform(({ id, price }) => ({ id, cents: price.amount * 100 })),
    }),
  },
});

const answer = await prints.get({ print: "print-1" });

if (answer.status === "ok") {
  console.log(answer.data.cents);
}
```

**A date in an answer is a text**, as JSON has none. So `z.date()` in an `output` compiles and always throws. Let the schema read the text:

```ts
import { call } from "@priemskiyyy/dial";
import { z } from "zod";

const Time = z.iso
  .datetime({ offset: true })
  .transform((text) => new Date(text));

const get = call("GET /prints/:print", {
  output: z.object({ ordered: Time, sent: Time.nullable() }),
});
```

Do not take `z.coerce.date()` for it: that makes 1970 out of a `null`, and says nothing. In Valibot it is `v.pipe(v.string(), v.isoTimestamp(), v.toDate())`, in ArkType `"string.date.iso.parse"`, in Effect `Schema.DateFromString`. A company that counts seconds, as Stripe does, needs `z.number().transform((seconds) => new Date(seconds * 1_000))`. A fake answers as the company does, so with the text or the number.

What `input` gives is what goes to them, as JSON. So a date in it is written down as a text. JSON has no word for a `Set`, a `Map`, a `Uint8Array`, `NaN` and `Infinity`, for a date that is none and for an `undefined` in a list, and would send something else without a word. So they are a `"wrong input"`, and nothing is sent.

Dial reads the input at the call. So a loop may fill the same object again for the next order. Only with a schema that has to wait, as one with an `async` check does, leave the object alone until the answer is there.

A `GET` has no body, and its fields go into the address. A company that takes forms and no JSON gets one with `body: "form"`:

```ts
import { call } from "@priemskiyyy/dial";
import { z } from "zod";

const refund = call("POST /refunds", {
  body: "form",
  input: z.object({
    charge: z.string(),
    "metadata[job]": z.string(),
    "expand[]": z.array(z.string()).optional(),
  }),
  output: z.object({ id: z.string() }),
});

console.log(refund.route);
```

An address and a form are flat. They take texts, numbers, booleans and lists of them. A list is its field once for each value: `state=SENT&state=PRINTING`. An empty one is refused, as it would look like no filter at all. Many servers take an address of about 8,000 characters and no more, so ask in parts for a long one. What is nested gets the name that it has there, such as `metadata[job]`. A field that is `undefined` is left out.

## An answer without a body

For a 204, or a 200 with nothing in it, the data is `null`. A schema that only knows `undefined`, such as `z.void()`, gets that:

```ts
import { call } from "@priemskiyyy/dial";
import { z } from "zod";

const cancel = call("DELETE /prints/:print", {
  output: z.null(),
  errors: { 404: "not found" },
});

console.log(cancel.route);
```

## Describe only what you read

`z.object` drops the fields that it does not know, so the company may add some whenever it likes. A strict object makes a `"changed"` out of every field that is new, and that is an error on a day when nobody at your place did anything.

## Many calls that look alike

A function can describe them. Let it keep the path as it was written, with `const` in front of the type. A path that ends in a `string` has lost its names, and then no input fits.

```ts
import { call, dial } from "@priemskiyyy/dial";
import { z } from "zod";

const Thing = z.object({ id: z.string() });

const read = <const Path extends string>(path: Path) =>
  call(`GET /${path}`, { output: Thing, errors: { 404: "not found" } });

const prints = dial({
  url: "https://api.prints.test/v1",
  auth: (headers) => headers.set("authorization", "Bearer secret"),
  calls: {
    print: read("prints/:print"),
    face: read("prints/:print/faces/:face"),
  },
});

const answer = await prints.face({ print: "print-1", face: "front" });

console.log(answer.status);
```

What `call` checks about an `input`, it cannot check for a type that nobody knows yet. So a helper that takes the input as well asks for it as `call` does, and says its types out loud:

```ts
import { call } from "@priemskiyyy/dial";
import type {
  CallDefinition,
  ErrorNames,
  Route,
  StandardSchema,
} from "@priemskiyyy/dial";
import { z } from "zod";

const Made = z.object({ id: z.string() });

type Create<
  R extends Route,
  Input extends StandardSchema,
  Errors extends ErrorNames,
> = CallDefinition<R, Input, typeof Made, Errors, "required">;

const create = <
  const R extends Route,
  Input extends StandardSchema,
  const Errors extends ErrorNames = Record<never, never>,
>(
  route: R,
  { input, errors }: Pick<Create<R, Input, Errors>, "input" | "errors">,
) =>
  call<R, typeof Made, Input, Errors, "required">(route, {
    input,
    errors,
    output: Made,
    key: "required",
  });

const order = create("POST /prints", {
  input: z.object({ quote: z.string() }),
  errors: { 402: "no money" },
});

console.log(order.key);
```
