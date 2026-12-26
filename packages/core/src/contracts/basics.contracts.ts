import { match } from "ts-pattern";
import { fake } from "src/testing";
import { prints } from "src/utils/prints.fixture";

// The mistakes that matter most. This file is wrong on purpose: `pnpm test:contracts` reads what TypeScript says about it.

const quote = { text: "x" };
const address = { street: "s", city: "c" };

// @ts-expect-error a write that costs money needs a key
await prints.prints.order({ quote, address });

// @ts-expect-error the address has a name in the path, and it was forgotten
await prints.prints.get({});

match(await prints.prints.get({ print: "1" }))
  .with({ status: "ok" }, () => 1)
  // @ts-expect-error a forgotten answer
  .exhaustive();

match(await prints.prints.get({ print: "1" }))
  // @ts-expect-error "no money" is not an answer of this call
  .with({ status: "no money" }, () => 1)
  .otherwise(() => 2);

// @ts-expect-error a list has pages, one print has none
prints.prints.get.all({ print: "1" });

// @ts-expect-error a fake that answers something else
fake(prints, { prints: { get: () => ({ id: 1 }) } });
