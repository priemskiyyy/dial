---
title: Real companies
description: "How the APIs of Stripe, Twilio, GitHub, Google and Slack look in Dial, and what does not fit."
---

# Real companies

Six APIs, each with its own habit. They were written after the descriptions that these companies publish, and checked against them and their examples. Only the one of Cloud Storage was checked against the client that Google publishes, as its description does not mention `location`. Nobody has sent one of them to the real company yet, so try yours with a test account first.

## Stripe: forms and a key

Stripe takes forms and no JSON. `body: "form"` sends one.

```ts
import { bearer, call, dial, pages } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

/** Why, for your logs. A customer may see `error.message`. */
const Declined = z.object({
  error: z.object({ decline_code: z.string().optional() }),
});

const Payment = z.object({
  id: z.string(),
  status: z.string(),
  amount: z.number(),
});

export const stripe = dial({
  url: "https://api.stripe.com/v1",
  auth: bearer(env.STRIPE_SECRET),
  calls: {
    pay: call("POST /payment_intents", {
      body: "form",
      input: z.object({
        amount: z.number().int(),
        currency: z.string(),
        "metadata[order]": z.string(),
        "expand[]": z.array(z.string()).optional(),
      }),
      output: Payment,
      errors: { 402: { name: "declined", data: Declined } },
      key: "required",
    }),
    list: pages(
      call("GET /payment_intents?limit=100", {
        input: z.object({
          customer: z.string().optional(),
          starting_after: z.string().optional(),
        }),
        output: z.object({ data: z.array(Payment), has_more: z.boolean() }),
      }),
      ({ data, has_more }, _headers, address) => {
        const last = data.at(-1);

        if (!has_more || last === undefined) {
          return null;
        }

        address.searchParams.set("starting_after", last.id);

        return address.href;
      },
    ),
  },
});

const paid = await stripe.pay(
  { amount: 4200, currency: "eur", "metadata[order]": "order-17" },
  { key: "order-17" },
);

console.log(
  paid.status === "declined" ? paid.data.error.decline_code : paid.status,
);
```

A form is flat, as an address is. What is nested gets the name that it has in the form, `metadata[order]`, and a list is its field once for each value. A schema may do that for you with a `transform`.

**Stripe keeps what it said first to a key**, for a day at least, as [its documentation](https://docs.stripe.com/api/idempotent_requests) says. Two things follow:

- A card that was declined stays declined for that key. Another card is another intention, so it takes a key of its own, such as `order-17-card-2`.
- An error 500 stays one too. When the same key still says `"broken"` after a while, look in the list whether the payment is there, before you take a new key.

The same key twice at the same moment, as after a double click, gets a 409. Dial throws it when it is the answer to a first try, so let only one of them through, with a lock in your own database.

## Twilio: a form without a key

`auth` is a function that writes headers, so a name and a password are three lines.

```ts
import { call, dial } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

export const twilio = dial({
  url: "https://api.twilio.com/2010-04-01",
  auth: (headers) => {
    const pair = btoa(`${env.TWILIO_ACCOUNT}:${env.TWILIO_SECRET}`);

    headers.set("authorization", `Basic ${pair}`);
  },
  calls: {
    send: call("POST /Accounts/:account/Messages.json", {
      body: "form",
      input: z.object({ To: z.string(), From: z.string(), Body: z.string() }),
      output: z.object({ sid: z.string(), status: z.string() }),
    }),
  },
});
```

Their description has no key, so the call has none either. Then Dial sends a message once and never again, and `"unavailable"` means that somebody has to look whether it went out.

## GitHub: the next page is in a header

`next` gets the headers of a page as its second argument.

```ts
import { bearer, call, dial, pages } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const readNext = (headers: Headers) =>
  headers.get("link")?.match(/<([^>]+)>; rel="next"/)?.[1] ?? null;

export const github = dial({
  url: "https://api.github.com",
  auth: bearer(env.GITHUB_SECRET),
  calls: {
    issues: pages(
      call("GET /repos/:owner/:repo/issues", {
        input: z.object({ state: z.enum(["open", "closed", "all"]) }),
        output: z.array(z.object({ number: z.number(), title: z.string() })),
        errors: { 404: "not found" },
      }),
      (_page, headers) => readNext(headers),
    ),
  },
});
```

GitHub may say 403 to whoever asks too often. Without a name that is `"refused"`, as if the secret were wrong. `limit` keeps you below what they allow.

## Google: a colon in the path

A colon right behind a letter or a digit is only a colon, so `/messages:send` is written as Google writes it. In `/:lat,:lng` both are names. A token that lives for an hour is put in by `auth`, before every try. `fetchToken` is yours: Google's own `google-auth-library` has one. [Secrets](./secrets.md#a-token-that-runs-out) shows how to write one, for a company that gives it for a name and a secret.

```ts
import { call, dial } from "@priemskiyyy/dial";
import { fetchToken } from "src/token";
import { z } from "zod";

export const firebase = dial({
  url: "https://fcm.googleapis.com/v1",
  auth: async (headers) => {
    headers.set("authorization", `Bearer ${await fetchToken()}`);
  },
  calls: {
    send: call("POST /projects/:project/messages:send", {
      input: z.object({
        message: z.object({
          token: z.string(),
          notification: z.object({ title: z.string(), body: z.string() }),
        }),
      }),
      output: z.object({ name: z.string() }),
      errors: { 404: "device is gone" },
    }),
  },
});
```

## Slack: "ok" is not okay

Slack says 200 to nearly everything, and writes into the answer whether it worked. For Dial that is an answer, so the schema has to know both.

```ts
import { bearer, call, dial } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

export const slack = dial({
  url: "https://slack.com/api",
  auth: bearer(env.SLACK_SECRET),
  calls: {
    post: call("POST /chat.postMessage", {
      input: z.object({ channel: z.string(), text: z.string() }),
      output: z.discriminatedUnion("ok", [
        z.object({ ok: z.literal(true), ts: z.string() }),
        z.object({ ok: z.literal(false), error: z.string() }),
      ]),
    }),
  },
});
```

`status: "ok"` then only says that they answered. Look at `data.ok` as well.

## Google Cloud Storage

An upload that can go on after a cut line begins with one call. Its answer has no body, and the address for the bytes is in `location`:

```ts
import { bearer, call, dial } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const storage = dial({
  url: "https://storage.googleapis.com/upload/storage/v1",
  auth: bearer(env.PRINTS_SECRET),
  calls: {
    create: call("POST /b/:bucket/o?uploadType=resumable&ifGenerationMatch=0", {
      input: z.object({ name: z.string(), contentType: z.string() }),
      output: z.null(),
      headers: z.object({ location: z.url() }),
      errors: { 412: "already there" },
    }),
  },
});

const opened = await storage.create({
  bucket: "photos",
  name: "cat.jpg",
  contentType: "image/jpeg",
});

console.log(opened.status);
```

The bytes go to `opened.headers.location` with `fetch`, as Dial sends no files. Google says that whoever has this address may upload until it runs out, so do not log it. A header that differs from call to call, such as `x-upload-content-length`, cannot be sent. Google does not ask for that one.

## What does not fit

- **A key in the body**, as Square has it. `key` stands in a header, so here it is a field of your input, and Dial does not know that it is one. It sends the call once and never again. Ask again yourself with the same input.
- **Files.** A body is JSON or a form, and no `multipart/form-data`.
- **A header that differs from call to call.** `auth` writes the same ones for every call. A field goes into the address or the body.
- **An answer that is no JSON**, such as a PDF or a list in CSV.

Use `fetch` for those.
