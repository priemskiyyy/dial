# @priemskiyyy/dial-effect

The calls of [`@priemskiyyy/dial`](https://github.com/priemskiyyy/dial#readme) as effects: the data is the value, and every other answer an error with a tag.

```ts
import { bearer, call, dial } from "@priemskiyyy/dial";
import { forEffect } from "@priemskiyyy/dial-effect";
import { Effect } from "effect";
import { env } from "src/env";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer(env.PRINTS_SECRET),
  calls: {
    get: call("GET /prints/:print", {
      output: z.object({ id: z.string() }),
      errors: { 404: "not found" },
    }),
  },
});

const printer = forEffect(prints);

const findPrint = (print: string) =>
  printer.get({ print }).pipe(
    Effect.map(({ id }) => `${id} is there`),
    Effect.catchTags({
      "not found": () => Effect.succeed("nobody knows it"),
      unavailable: ({ again }) => Effect.succeed(`ask again in ${again.in}`),
    }),
  );

console.log(await Effect.runPromise(findPrint("print-1")));
```

- A `DialError` is a defect. Nobody can act on a wrong secret while the program runs, so it is not in the type of the errors.
- Interrupting the fiber stops the request, and nothing is tried again.
- An effect that runs twice asks twice. A write with a `key` takes the same one along, so the company does it once. Never put `Effect.retry` around a write without one.
