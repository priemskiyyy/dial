---
title: Testing
description: "A fake that answers only what the real company could, attack, which lets everything go wrong, and stress, which does it many times at once."
---

# Testing

`fake` gives you the same API without a network. It reads the calls that you described, so there is nothing to describe again.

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
    get: call("GET /prints/:print", {
      output: Print,
      errors: { 404: "not found" },
    }),
    order: call("POST /prints", {
      input: z.object({ quote: z.string() }),
      output: Print,
      errors: { 402: "no money" },
      key: "required",
    }),
  },
});
```

Let your code take the API as an argument. Then a test hands it the fake, and nothing has to be mocked.

```ts
// src/describePrint.ts
import type { prints } from "src/prints";
import { match } from "ts-pattern";

type Services = { prints: Pick<typeof prints, "get"> };

export const describePrint = async ({ prints }: Services, print: string) =>
  match(await prints.get({ print }))
    .with({ status: "ok" }, ({ data }) => data.state.toLowerCase())
    .with({ status: "not found" }, () => "unknown")
    .with({ status: "unavailable" }, ({ again }) => `ask in ${again.in}`)
    .exhaustive();
```

```ts
import { fake } from "@priemskiyyy/dial/testing";
import { describePrint } from "src/describePrint";
import { prints } from "src/prints";
import { expect, test } from "vitest";

test("every answer has a text", async () => {
  const { api, sent } = fake(prints, {
    get: ({ print }) => {
      if (print === "print-1") {
        return { id: print, state: "SENT" };
      }

      if (print === "print-2") {
        return {
          status: "unavailable",
          because: "too busy",
          again: { in: "60s" },
        };
      }

      return { status: "not found" };
    },
  });

  expect(await describePrint({ prints: api }, "print-1")).toBe("sent");
  expect(await describePrint({ prints: api }, "print-2")).toBe("ask in 60s");
  expect(await describePrint({ prints: api }, "print-3")).toBe("unknown");
  expect(sent[0]).toEqual({
    call: "get",
    input: { print: "print-1" },
    key: undefined,
  });
});
```

## What a fake may say

- the data, as the company would send it, before the schema reads it,
- `{ status: "ok", data }`, which data with a `status` of its own needs. It takes `headers` as well, for a list that looks for its next page there. Where a call describes `headers`, this is the only way to say them, and they have to be there, as texts,
- a name that this call has in `errors`, with its `data` where they are described: `{ status: "no money", data: { missing: 3 } }`,
- `unavailable`, with `because` and `again`.

Anything else does not compile, and throws when somebody got around the compiler. A call that you left out throws too, with its name. So a test never goes on with an answer that nobody thought of.

The input is checked as well, and a call without its key is refused, exactly as the real one does.

For a call with [pages](./pages.md), the second argument says which one is wanted: `page` is `null` for the first, and then the address that the page before it gave.

## Let everything go wrong

A fake shows what happens in the case that you thought of. `attack` looks for the other ones. It plays your code again and again, each time with other trouble, and throws the first story in which `check` fails.

This job asks once and says how it went. A queue runs it again for as long as that is `"unavailable"`:

```ts
// src/orderPrint.ts
import type { prints } from "src/prints";

type Services = { prints: Pick<typeof prints, "order"> };

export const orderPrint = async ({ prints }: Services, job: { id: string }) => {
  const answer = await prints.order(
    { quote: "Less, but better." },
    { key: job.id },
  );

  return answer.status;
};
```

The real queue waits in between. In a test nobody has to, so this one does not:

```ts
// src/queue.fixture.ts
export const untilDone = async <Status extends string>(
  run: () => Promise<Status>,
) => {
  for (;;) {
    const status = await run();

    if (status !== "unavailable") {
      return status;
    }
  }
};
```

```ts
import { attack } from "@priemskiyyy/dial/testing";
import { orderPrint } from "src/orderPrint";
import { prints } from "src/prints";
import { untilDone } from "src/queue.fixture";
import { expect, test } from "vitest";

test("whatever goes wrong, one job is one print", async () => {
  await attack(prints, {
    answers: () => ({ order: () => ({ id: "print-1", state: "PRINTING" }) }),
    act: (api) => untilDone(() => orderPrint({ prints: api }, { id: "job-1" })),
    check: ({ result, done }) => {
      expect(done).toHaveLength(result === "ok" ? 1 : 0);
    },
  });
});
```

Had the job made a new key for every try, it would fail with the story that shows it:

```
expected [ { call: 'order', …(2) }, …(1) ] to have a length of 1 but got 2

  1. order with the key "try-1", but the answer is lost
  2. order with the key "try-2"
```

**What can go wrong** is read from the description of each call. It answers with each name that it has in `errors`. It is `unavailable`, for each of the four reasons, and they did nothing. Or, when it is a write, it is `unavailable` for each of them though they did it. So no reason tells your code whether something was done. There is one exception: `"too busy"` for a write that is asked only once, as they refused it before they began. And a `DELETE` without a key hears your name for 404 or 410 though they did it, as [the second try](./trying-again.md) finds nothing any more.

**The company in it does what it is asked for.** `sent` has every call that was made, `done` every one that they really did. A key is honoured: the same one again is not done twice, and gets the same answer. The same key with another input or for another call throws, as the second thing would never be done. That goes for a key that they refused as well. What they refused they may do later, for the same key and the same input.

**The shortest story comes first.** First nothing goes wrong, then one thing, then two. `troubles` says how many at most, and 2 is the default. Code that asks forever is stopped after 1,000 calls.

**A name that comes with data needs a sample of them**, as a schema cannot make one up. Write it as the company would send it:

```ts
import { call, dial } from "@priemskiyyy/dial";
import { attack } from "@priemskiyyy/dial/testing";
import { expect, test } from "vitest";
import { z } from "zod";

const shop = dial({
  url: "https://api.shop.test",
  calls: {
    order: call("POST /orders", {
      output: z.object({ id: z.string() }),
      errors: {
        402: { name: "no money", data: z.object({ missing: z.number() }) },
      },
      key: "required",
    }),
  },
});

const order = async (api: typeof shop) => {
  const answer = await api.order({}, { key: "job-1" });

  if (answer.status === "no money") {
    return `${answer.data.missing} cents short`;
  }

  return answer.status;
};

test("whoever has too little hears how much is missing", async () => {
  const told = new Set<string>();

  await attack(shop, {
    answers: () => ({ order: () => ({ id: "order-1" }) }),
    samples: { order: { "no money": { missing: 3 } } },
    act: order,
    check: ({ result }) => {
      told.add(result);
    },
  });

  expect([...told].sort()).toEqual(["3 cents short", "ok", "unavailable"]);
});
```

Without the sample, the story in which it is needed fails and says so. It is not left out. Where two statuses have one name and other data, each needs a sample under its status: `samples: { order: { 402: { missing: 3 }, 422: { field: "zip" } } }`.

**What the test itself gets wrong ends the story**, also when your code catches every error: a call that nobody described, an answer that the company could never give, one key for two things. Only what your fake throws by itself reaches your code.

It is not random. The same code gives the same stories, in the same order. `answers` is a function, as every story begins with a new company. When your code writes into a database, begin a new one there too.

## Several companies

Most money gets lost between two companies: it is ordered, and nobody hears of it. So all three take several at once, each under a name of yours.

```ts
// src/mail.ts
import { call, dial } from "@priemskiyyy/dial";
import { z } from "zod";

export const mail = dial({
  url: "https://api.mail.test",
  calls: {
    send: call("POST /letters", {
      input: z.object({ to: z.string(), text: z.string() }),
      output: z.null(),
      key: "required",
    }),
  },
});
```

```ts
// src/orderAndTell.ts
import type { mail } from "src/mail";
import type { prints } from "src/prints";

type Services = {
  prints: Pick<typeof prints, "order">;
  mail: Pick<typeof mail, "send">;
};

type Job = { id: string; to: string };

export const orderAndTell = async ({ prints, mail }: Services, job: Job) => {
  const ordered = await prints.order(
    { quote: "Less, but better." },
    { key: `${job.id}-order` },
  );

  if (ordered.status !== "ok") {
    return ordered.status;
  }

  const told = await mail.send(
    { to: job.to, text: `We print ${ordered.data.id}.` },
    { key: `${job.id}-letter` },
  );

  return told.status;
};
```

```ts
import { attack } from "@priemskiyyy/dial/testing";
import { mail } from "src/mail";
import { orderAndTell } from "src/orderAndTell";
import { prints } from "src/prints";
import { untilDone } from "src/queue.fixture";
import { expect, test } from "vitest";

const job = { id: "job-1", to: "ada@example.com" };

test("whoever has a print has a letter, and only one of each", async () => {
  await attack(
    { prints, mail },
    {
      answers: () => ({
        prints: { order: () => ({ id: "print-1", state: "PRINTING" }) },
        mail: { send: () => null },
      }),
      act: (api) => untilDone(() => orderAndTell(api, job)),
      check: ({ result, done }) => {
        const names = done.map(({ call }) => call);

        expect(names).toEqual(
          result === "ok" ? ["prints.order", "mail.send"] : [],
        );
      },
    },
  );
});
```

`sent` and `done` hold the calls to all of them, in the order they were made. Each company has a book of keys of its own. Two APIs at one origin, such as `https://api.shop.test`, count as one company, so one key for both is refused. Whoever has two accounts there takes two keys as well. In a `stress`, each API has its own client too, with the limit and the timeout that you gave it, and `client` changes all of them. If your app holds them in an `interface` or a class, spread it: `attack({ ...services }, …)`. TypeScript takes these only as a plain object.

## Many at once

`attack` plays one story after the other. `stress` runs your code many times at the same time, with the real client: its limit, its timeout and its tries. Only the company is another one. It is broken, busy or slow now and then, or it cuts the line behind the work.

```ts
// src/manyOrders.ts
import { stress } from "@priemskiyyy/dial/testing";
import { orderPrint } from "src/orderPrint";
import { prints } from "src/prints";
import { untilDone } from "src/queue.fixture";

export default stress(prints, {
  answers: () => ({ order: () => ({ id: "print-1", state: "PRINTING" }) }),
  act: (api, run) =>
    untilDone(() => orderPrint({ prints: api }, { id: `job-${run}` })),
  check: ({ results, done }) => {
    if (done.length !== results.length) {
      throw new Error("One job is not one print.");
    }
  },
  times: 1_000,
  atOnce: 50,
});
```

With `@priemskiyyy/dial-cli` installed and `"stress": "dial-stress src/manyOrders.ts"` among the scripts of your `package.json`, this runs it. Nothing reaches the real company, so any word will do as the secret:

```sh
PRINTS_SECRET=none npm run stress
```

```
1,000 runs, 50 at once, with the seed "dial", in 12.4 s.

  order  ok 1,000, broken 2, offline 1

1,003 calls became 1,184 requests. Half of the calls took 5 ms at most, 95 of 100 took 1,198 ms, and the longest 10,540 ms.
The company did 1,000 things.
2 calls ended with "unavailable" though the work was done. Only the same key again finds that out.

No problem was found.
```

`--times`, `--at-once` and `--seed` come before what the file says, and `--json` prints the report for a program. For that one, npm has to be quiet as well: `npm run --silent stress -- --json`. It exits with 1 when there was a problem, and with 2 when it could not do it.

- **`troubles`** says how likely each one is: `{ broken: 0.2, "too slow": 0 }`. Those that you leave out stay as they are, which is 0.05 each, and 0.01 for `"too slow"`, as that one costs a whole timeout.
- **`client`** changes the limit, the timeout or the tries for this run. A limit of 100 a minute makes 1,000 calls take ten minutes, here as well. `{ limit: undefined }` takes it away.
- **`seed`** decides who has which trouble. The same run has the same trouble again, in whatever order the runs arrive, and also when your code makes its keys by chance. The trouble belongs to the first `order` of run 7, to its second one, and so on.
- **A problem** is whatever `act` or `check` throws. What the test itself got wrong is one too, such as a call without an answer, or one key for two things. It ends its call at once, and is no trouble of the company. The report counts equal ones together, and says the lowest `run` that had it. With the same seed, that one has the same trouble again.

Node loads the file as it is, and only leaves its types out. So an `enum` or another thing of TypeScript that is more than a type does not load. An import may leave out `.ts`, and `src/prints` is looked for in the folder where the command runs. Another alias, like `@/prints`, is not found.

What your code logs goes to stderr, so that stdout has the report only. Only what goes past Node still gets in: `fs.writeSync(1, ...)`, and a child process that takes over the output, as `fork()` does and `stdio: "inherit"`. The command ends with its report, even when your code still holds a server or a database open. A promise that failed and that nobody waited for is a problem of the report as well, also when your app listens to `unhandledRejection` itself. When nothing was asked for ten seconds and there is no report yet, it says so there and goes on, as somebody may wait for a lock that nobody gives back.

The command puts the company behind a real socket on your machine. In a test there is none. Give that one more time than the five seconds of Vitest, as one silent company costs a whole `timeout` of your API:

```ts
import { expect, test } from "vitest";
import manyOrders from "src/manyOrders";

test("a hundred jobs at once are a hundred prints", async () => {
  const { problems, done } = await manyOrders.run({ times: 100, seed: "a" });

  expect(problems).toEqual([]);
  expect(done).toBe(100);
}, 60_000);
```

## What a fake cannot tell you

That the company does what you described. `fake`, `attack` and `stress` believe you. Make each call once against their test mode before you ship, and let `"changed"` tell you afterwards.
