---
title: Pages
description: "Go through a list that comes in pages, without sending the secret to somebody else."
---

# Pages

Describe the call for one page, and say where a page names the next one.

```ts
// src/prints.ts
import { bearer, call, dial, pages } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

export const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  calls: {
    list: pages(
      call("GET /prints", {
        input: z.object({ state: z.enum(["PRINTING", "SENT"]).optional() }),
        output: z.object({
          prints: z.array(z.object({ id: z.string() })),
          next: z.string().nullable(),
        }),
      }),
      ({ next }) => next,
    ),
  },
});
```

```ts
import { prints } from "src/prints";

const first = await prints.list({ state: "SENT" });

console.log(first.status);

for await (const page of prints.list.all({ state: "SENT" })) {
  console.log(page.prints.length);
}
```

`next` is an address, whole or only the end of one, and `null` on the last page.

## A page that names only a place

Many companies give no address, but a token or the last id. Then build the address from the one of this page. It is the third argument, with everything that was asked for, and yours to change:

```ts
// src/archive.ts
import { bearer, call, dial, pages } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

export const archive = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  calls: {
    list: pages(
      call("GET /prints", {
        input: z.object({
          state: z.enum(["PRINTING", "SENT"]).optional(),
          cursor: z.string().optional(),
        }),
        output: z.object({
          prints: z.array(z.object({ id: z.string() })),
          cursor: z.string().optional(),
        }),
      }),
      ({ cursor }, _headers, address) => {
        if (cursor === undefined) {
          return null;
        }

        address.searchParams.set("cursor", cursor);

        return address.href;
      },
    ),
  },
});
```

`?cursor=abc` alone would be an address too, but it replaces the whole query. The filter would be gone, and from the second page on you would get everything.

## Go on where you stopped

As `cursor` is a field of the input above, a list can begin in the middle. A long job saves the place behind each page, and goes on from there the next time. The last page has no place, which would mean the beginning again. So the job has to know that it is done:

```ts
import { archive } from "src/archive";

// Yours to keep, in a database for example.
const job: { cursor?: string | undefined; isDone: boolean } = { isDone: false };

if (!job.isDone) {
  const rest = archive.list.all({ state: "SENT", cursor: job.cursor });

  for await (const page of rest) {
    console.log(page.prints.map(({ id }) => id));
    job.cursor = page.cursor;
    job.isDone = page.cursor === undefined;
  }
}
```

## In a job, ask page by page

`.all()` throws when a page does not come. A job wants to know why, and when to come again. `list()` asks for one page, and answers as every call does, with a name of yours or with `"unavailable"`:

```ts
import { archive } from "src/archive";

// Yours to keep, as above.
const job: { cursor?: string | undefined; isDone: boolean } = { isDone: false };

while (!job.isDone) {
  const answer = await archive.list({ state: "SENT", cursor: job.cursor });

  if (answer.status === "unavailable") {
    console.log(`Put the job back for ${answer.again.in}.`);
    break;
  }

  console.log(answer.data.prints.map(({ id }) => id));
  job.cursor = answer.data.cursor;
  job.isDone = answer.data.cursor === undefined;
}
```

Do the same where a name of yours is ordinary for the first page, such as 404 for a customer whom they have never seen. When their page names an address and not a place, take only the place out of it, with `new URL(next, url).searchParams.get("cursor")`. A loop of your own does not notice when they send you round in a circle, as `.all()` does.

## A page that names the next one in a header

GitHub does so in `Link`. The headers are the second argument:

```ts
import { call, pages } from "@priemskiyyy/dial";
import { z } from "zod";

const issues = pages(
  call("GET /issues", { output: z.array(z.object({ title: z.string() })) }),
  (_page, headers) =>
    headers.get("link")?.match(/<([^>]+)>; rel="next"/)?.[1] ?? null,
);

console.log(issues.route);
```

## What `.all()` refuses

The secret goes along to every page, so Dial looks where it goes. It throws `"unexpected"` when a page points

- to another company, however that is written down,
- to a page that it gave before, because that would never end,
- to something that can be no address, such as `https://`.

A text such as `abc123` can be one: it is the end of an address, as in a link of a web page. So a token that is not built into an address is asked for as `/v1/abc123`, at the same company, and nobody finds it.

It throws as well when a page does not come: when it is unavailable after the usual tries, or when they answer with a name of yours. That goes for the first page too. The message says which page it was, why, and when they want to be asked again. What you got until then is yours. It does not go on in the middle by itself, but [you can](#go-on-where-you-stopped). Where such an answer belongs to an ordinary day, [ask page by page](#in-a-job-ask-page-by-page).
