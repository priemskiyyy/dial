---
title: Trying again
description: "Tries, keys, waits, limits and timeouts: how nothing that costs money happens twice."
---

# Trying again

**Nothing that costs money happens twice.** So Dial tries again only where a second time changes nothing.

| Call                                   | Tried again                             |
| -------------------------------------- | --------------------------------------- |
| `GET`, `PUT`, `DELETE`                 | yes                                     |
| `POST`, `PATCH`                        | no. Dial sends it once, and never again |
| `POST`, `PATCH` with `key: "required"` | yes, with the same key each time        |

`PUT` and `DELETE` are repeated because HTTP says that doing them twice is the same as once. If a company does it differently, give that call a key too.

The **answer** may differ, though. When the line is cut behind a `DELETE` that worked, the second try finds nothing, and you hear your name for 404. So **give a `DELETE` a name for 404**, and take it for done. Without one, a removal that worked is thrown as `"unexpected"`. [`attack`](./testing.md) plays that story too, where 404 has a name. A company may also have something else to say to a `PUT` that it did already, such as 409. That is not in the description, so `attack` does not know it.

## The key

A line can be cut after they took your order and before you heard so. Nobody can know from here. So the order carries a key, and a company that supports keys does it once for each of them.

```ts
import { bearer, call, dial } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  timeout: "10s",
  tries: 3,
  limit: { times: 100, per: "1m" },
  calls: {
    order: call("POST /prints", {
      input: z.object({ address: z.object({ street: z.string() }) }),
      output: z.object({ id: z.string() }),
      key: "required",
    }),
  },
});

const job = { id: "job-17" };
const input = { address: { street: "Torstr. 1" } };

const first = await prints.order(input, { key: job.id });
const second = await prints.order(input, { key: job.id });

console.log(first, second); // The same print. It was ordered once.
```

Take a key that belongs to the **intention**, and that you still have after a restart: the id of a job, of an order, of an invoice. A fresh `randomUUID()` in this line is a new order each time.

One key names one intention. When one job makes two calls, each takes a key of its own, such as `job-17-order` and `job-17-letter`: many companies keep all keys in one place, and refuse the second call or answer it with what the first one got.

A key also has to differ from every key that ever reached this account. The number of a database is not enough, as every database counts from 1: that of your second app, and yours after you set it up again. They would refuse the order, or answer it with an old one. Put a name in front that is yours alone, such as `shop-job-17`.

**After a refusal, look at what changes.** The same order again, now that somebody filled the account, is the same intention and keeps its key. A shorter text or another card is another one, and needs a new key, such as `job-17-order-2`. Some companies, like [Stripe](./companies.md#stripe-forms-and-a-key), say the first refusal again to the same key, whatever has changed there meanwhile. With those, every new attempt takes a new key.

The header is `Idempotency-Key`. A company that calls it something else gets `keyHeader: "x-request-id"` in `dial()`.

`key: "required"` is a promise that you make for them. Look into their documentation whether they keep it, and for how long: many forget a key after a day.

Some answer 409 to a second try while the first one still runs. So behind a try of its own that may have reached them, Dial takes a 409 for that. It waits and asks again, and says `"unavailable"`, because `"too slow"`, when it takes too long. Ask again later with the same key. This goes only for a call with a key.

A 409 to the first try is thrown, as nobody can tell what it means. It may be an earlier run of your job, a double click that sends one key twice at the same moment, or a real conflict, such as an email that is taken. If a 409 of theirs can be a real conflict, give it a name: `errors: { 409: "taken" }`. A name always comes first, also in the second try. So where they use 409 for both, it may also mean that your own order is still running. Without a name, a real conflict behind a line that was cut is `"unavailable"` at first, and is thrown when your job asks again.

## The waits

| After                               | Dial waits                                                        |
| ----------------------------------- | ----------------------------------------------------------------- |
| the first try that failed           | 200 ms, up to a quarter more or less                              |
| the second, the third               | 400 ms, 800 ms, and so on, up to about five seconds               |
| `Retry-After`, five seconds at most | what they asked for, up to a quarter more, and never less         |
| `Retry-After` for longer            | not at all. You get `"unavailable"` with their time in `again.in` |

The chance in it is there so that a thousand servers do not come back in the same moment. A request of a user must not hang, so nobody waits here for a minute. `Retry-After` may be seconds or a date. After a 429, nothing at all or `0` counts as one second.

## The timeout

`timeout` is for one try, with its body. The default is ten seconds. With three tries and their waits, a call takes less than a minute, and longer only when it waits for the `limit` or for your `auth`. Give a `fetch` in there a timeout of its own.

For a user who waits, pass a signal:

```ts
import { call, dial } from "@priemskiyyy/dial";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  auth: (headers) => headers.set("authorization", "Bearer secret"),
  calls: {
    get: call("GET /prints/:print", { output: z.object({ id: z.string() }) }),
  },
});

const signal = AbortSignal.timeout(3_000);
const answer = await prints.get({ print: "print-1" }, { signal });

console.log(answer.status);
```

A signal stops the request, a wait between two tries, and the waits for the limit and for `auth`. The call then throws the reason of the signal.

## The limit

`limit: { times: 100, per: "1m" }` lets a hundred requests start in any minute, and makes the others wait in the order they came. Every try counts, as the company counts them too.

Whoever gives up leaves the line, and holds nobody up. A call whose `auth` breaks was never sent, and does not count. When `auth` has to fetch something, the requests keep to the limit after that as well.

Dial counts when a request leaves, and they count when it arrives. One request may take a moment longer than the next, so stay a little below the number in their documentation.

**It counts in one process.** Two servers with a limit of 100 may ask 200 times. Give each its share, or let the 429 come: Dial knows what to do with it.

**On Cloudflare Workers, share no `limit` between visitors.** One request cannot wake another there, so the runtime ends whoever waits in the line, and everybody behind them after that. Leave `limit` out and let the 429 come, or call `dial()` inside of the handler, and the limit counts for that visitor alone. Everything else can be shared.

## What `fetch` repeats by itself

`fetch` may send a request again without telling anybody. By its standard it does so after a `421`, "you came to the wrong server". Deno also does it when a line that it used before is cut. Both would send your order twice.

So a `POST` or a `PATCH` without a key goes out as a stream, with its length in the headers. A stream is gone once it was sent, and it arrives once. A `fetch` of your own gets it like that, and hands it on. (Deno leaves the length out.)

**On Bun, use 1.3.14 or newer.** An older one sends even a stream again when the line is cut, so an order without a key may arrive twice.

## See every try

A call that worked at the third try looks like any other. For your logs and numbers, hand in a `fetch` of your own. It is asked once for every try.

```ts
import { bearer, call, dial } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  fetch: async (address, request) => {
    const begun = performance.now();
    const { method } = request;
    const { pathname } = new URL(address);

    const log = (what: unknown) => {
      const took = Math.round(performance.now() - begun);

      console.log({ method, pathname, what, took });
    };

    try {
      const response = await fetch(address, request);

      log(response.status);

      return response;
    } catch (error) {
      // Dial only says "offline". Here is the reason, such as a name that nobody knows.
      log(error);

      throw error;
    }
  },
  calls: {
    get: call("GET /prints/:print", { output: z.object({ id: z.string() }) }),
  },
});

console.log(await prints.get({ print: "print-1" }));
```

Do not log `request` itself. Its headers hold the secret. The path holds what you put into it, and the search of an address what your `input` had.
