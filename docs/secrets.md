---
title: Secrets
description: "How a secret gets into a request, and how it stays with the company it belongs to."
---

# Secrets

## `auth` puts it into the headers

`bearer(secret)` is the only one that comes along, because it is the only one that everybody uses. Everything else is a function that gets the headers:

```ts
import { call, dial } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  auth: (headers) => {
    headers.set("x-api-key", env.PRINTS_SECRET);
    headers.set("authorization", `Bearer ${env.PRINTS_SECRET}`);
  },
  calls: {
    get: call("GET /prints/:print", { output: z.object({ id: z.string() }) }),
  },
});

console.log((await prints.get({ print: "print-1" })).status);
```

It runs before every try and may be `async`. What this function throws, the call throws. The `timeout` does not count here, so give a `fetch` in there one of its own.

## A token that runs out

Some companies give a token for a name and a secret, and it lives for an hour. The server that gives it is one more company, so describe it as one. They know no key, but a second token harms nobody. So this call takes a fresh one each time, and Dial tries it again.

```ts
// src/token.ts
import { randomUUID } from "node:crypto";
import { call, dial } from "@priemskiyyy/dial";
import type { Authenticate } from "@priemskiyyy/dial";
import { env } from "src/env";
import { z } from "zod";

const login = dial({
  url: "https://login.prints.test",
  // Everybody waits for this one, so not for long.
  timeout: "3s",
  calls: {
    token: call("POST /oauth/token", {
      body: "form",
      input: z.object({
        grant_type: z.literal("client_credentials"),
        client_id: z.string(),
        client_secret: z.string(),
      }),
      output: z.object({ access_token: z.string(), expires_in: z.number() }),
      key: "required",
    }),
  },
});

const none = { token: "", renewAt: 0, until: 0 };
let kept = none;

const renew = async () => {
  const begun = Date.now();

  const answer = await login.token(
    {
      grant_type: "client_credentials",
      client_id: env.PRINTS_ID,
      client_secret: env.PRINTS_SECRET,
    },
    { key: randomUUID() },
  );

  if (answer.status === "ok") {
    const { access_token, expires_in } = answer.data;

    // A tenth of its hour early, so that the old one still does when they are away.
    kept = {
      token: access_token,
      renewAt: begun + expires_in * 900,
      until: begun + expires_in * 1_000,
    };

    return answer;
  }

  // They are away. While the old one still does, nobody asks and waits again for a minute.
  kept = { ...kept, renewAt: Math.min(Date.now() + 60_000, kept.until) };

  return answer;
};

let coming: ReturnType<typeof renew> | null = null;

export const auth: Authenticate = async (headers) => {
  if (Date.now() >= kept.renewAt) {
    // Whoever comes meanwhile waits for the same one.
    coming ??= renew().finally(() => {
      coming = null;
    });

    const answer = await coming;

    if (answer.status === "unavailable" && Date.now() >= kept.until) {
      return answer;
    }
  }

  headers.set("authorization", `Bearer ${kept.token}`);

  return undefined;
};

/** For a token that they take back before its time. A late 401 may be about an older one, so it says which. */
export const forgetToken = (refused: string | null) => {
  if (refused === `Bearer ${kept.token}`) {
    kept = none;
  }
};
```

```ts
import { call, dial } from "@priemskiyyy/dial";
import { auth, forgetToken } from "src/token";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  auth,
  fetch: async (address, request) => {
    const response = await fetch(address, request);

    if (response.status === 401) {
      forgetToken(new Headers(request.headers).get("authorization"));
    }

    return response;
  },
  calls: {
    get: call("GET /prints/:print", { output: z.object({ id: z.string() }) }),
  },
});

console.log((await prints.get({ print: "print-1" })).status);
```

When `auth` gives back an `unavailable`, that is the answer of the call, and the time in `again.in` is the one of the server that gives the tokens. This try was not sent. An earlier one of the same call may have been, so a write asks again with the same key, as after [every `"unavailable"`](./answers.md#what-comes-back).

A 401 is still thrown, as Dial cannot know whether the token is old or the secret is wrong. The next call comes with a new token.

## Where it goes

Only to the origin of `url`: this scheme, this name, this port.

- **A redirect is not followed.** `fetch` would carry your headers along to wherever it points. You get `"unexpected"`, and write the right address into `url`.
- **A next page at another company is not asked.** See [Pages](./pages.md).
- **A name in the path stays one name.** `../admin` as an id would climb out of the path, so it is refused before anything is sent.
- **`http://` is accepted**, for a server on this machine and for private networks. Whoever is on that line can read the secret, so write `https://` for every real company.
- **No message of Dial has the secret in it**, not even when it cannot stand in a header, where `Headers` would print it. A company may write it into its answer, though, and up to 200 characters of an `"unexpected"` answer are in the message.
- **No message has an address or a field in it** that Dial put there. What your schema says about a wrong field is in it, though, and Valibot and Zod 3 may repeat the value. Zod 4 repeats the name of a field that it does not know.

## For servers only

Whoever has your app has everything in it. A secret in a browser or on a phone is not one, so call the company from your server, and let the app ask your server.
