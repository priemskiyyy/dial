# @priemskiyyy/dial-cli

The command `dial-stress`, for code that calls other companies with [`@priemskiyyy/dial`](https://github.com/priemskiyyy/dial#readme).

It runs your code many times at once against a company on your own machine, which is broken, busy or slow now and then, or cuts the line behind the work. Nothing reaches the real company.

```sh
npm install --save-dev @priemskiyyy/dial-cli
```

```ts
// src/manyOrders.ts
import { call, dial } from "@priemskiyyy/dial";
import { stress } from "@priemskiyyy/dial/testing";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  calls: {
    order: call("POST /prints", {
      input: z.object({ quote: z.string() }),
      output: z.object({ id: z.string() }),
      errors: { 402: "no money" },
      key: "required",
    }),
  },
});

export default stress(prints, {
  answers: () => ({ order: () => ({ id: "print-1" }) }),
  act: (api, run) =>
    api.order({ quote: "Less, but better." }, { key: `job-${run}` }),
  times: 1_000,
  atOnce: 50,
});
```

```json
{ "scripts": { "stress": "dial-stress src/manyOrders.ts" } }
```

```sh
npm run stress -- --times 5000 --seed monday
```

Run it as a script, as here. A script only finds what is installed. `npx dial-stress` would ask npm for a package of that name where ours is missing, and this one is named `@priemskiyyy/dial-cli`.

This file has everything in it, and needs Zod. Yours imports the `dial()` that your app has. That one asks for its secret as always, and here any word will do.

It exits with 0 when no problem was found, with 1 when there was one, and with 2 when it could not do it. That is a wrong option, a file that does not load, or a machine that cannot carry so many requests at once. What the report says, and what each option does, is in [Testing](https://github.com/priemskiyyy/dial/blob/main/docs/testing.md#many-at-once).
