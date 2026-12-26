import { call, dial } from "src/index";
import type { Unavailable } from "src/index";
import type { Equal } from "src/contracts/equal.fixture";
import { attack, fake } from "src/testing";
import type { Sent } from "src/testing";
import { prints } from "src/utils/prints.fixture";
import { z } from "zod";

type Calls = (typeof prints)["~dial"]["calls"];

// What was sent says which input it had.
const { sent } = fake(prints, {});

true satisfies Equal<
  (typeof sent)[number]["call"],
  "prints.get" | "prints.list" | "prints.order"
>;

for (const one of sent) {
  if (one.call === "prints.get") {
    true satisfies Equal<typeof one.input, { print: string }>;
    true satisfies Equal<typeof one.key, undefined>;
  }

  if (one.call === "prints.order") {
    one.input.address.city satisfies string;
    true satisfies Equal<typeof one.key, string>;
  }

  // @ts-expect-error a call that is not there
  if (one.call === "prints.cancel") {
    sent.pop();
  }
}

// Without an API in mind, it is any call at all.
true satisfies Equal<
  Sent,
  { call: string; input: unknown; key: string | undefined }
>;

await attack(prints, {
  answers: () => ({}),
  act: async (api) => api.prints.get({ print: "1" }),
  check: ({ result, done }) => {
    result.status satisfies "ok" | "not found" | Unavailable["status"];
    done satisfies Sent<Calls>[];
  },
});

// Several companies, and the code gets them as it gets the real ones.
await attack(
  { prints, letters: prints },
  {
    answers: () => ({ letters: {} }),
    act: async (apis) => {
      apis satisfies { prints: typeof prints; letters: typeof prints };

      const { status } = await apis.letters.prints.get({ print: "1" });

      return status;
    },
    check: ({ result, done }) => {
      true satisfies Equal<typeof result, "ok" | "not found" | "unavailable">;

      for (const one of done) {
        if (one.call === "letters.prints.get") {
          true satisfies Equal<typeof one.input, { print: string }>;
        }
      }
    },
  },
);

await attack(prints, {
  // @ts-expect-error a company begins every story anew, so this is a function
  answers: {},
  act: () => {},
  check: () => {},
});

await attack(prints, {
  answers: () => ({
    prints: {
      // @ts-expect-error an answer that this call does not have
      get: () => ({ status: "no money" }),
    },
  }),
  act: () => {},
  check: () => {},
});

await attack(prints, {
  answers: () => ({}),
  // @ts-expect-error your code gets the same API, so a name in the path is needed here too
  act: async (api) => api.prints.get({}),
  check: () => {},
});

// What comes with a name, as the company would send it. TypeScript once went too deep at the first one of these in a program, and at no later one.
const refusing = dial({
  url: "https://api.prints.test",
  calls: {
    order: call("POST /prints", {
      output: z.null(),
      errors: {
        402: {
          name: "no money",
          data: z.object({
            missing: z.string().transform((one) => Number.parseFloat(one)),
          }),
        },
        409: "taken",
      },
    }),
    get: call("GET /prints/:print", {
      output: z.null(),
      errors: { 404: "not found" },
    }),
  },
});

const tell = { answers: () => ({}), act: () => {}, check: () => {} };

await attack(refusing, {
  ...tell,
  samples: { order: { "no money": { missing: "2.5" } } },
});

await attack(refusing, {
  ...tell,
  // @ts-expect-error they send a text, and the schema makes a number of it
  samples: { order: { "no money": { missing: 2.5 } } },
});

await attack(refusing, {
  ...tell,
  // @ts-expect-error this name comes alone
  samples: { order: { taken: {} } },
});

await attack(refusing, {
  ...tell,
  // @ts-expect-error no name of this call has data
  samples: { get: {} },
});

fake(refusing, {
  order: () => ({ status: "no money", data: { missing: "2.5" } }),
});

await attack(refusing, {
  ...tell,
  samples: { order: { 402: { missing: "2.5" } } },
});

await attack(refusing, {
  ...tell,
  // @ts-expect-error what comes with 409 is only its name
  samples: { order: { 409: { missing: "2.5" } } },
});

fake(refusing, {
  // @ts-expect-error this name comes alone
  order: () => ({ status: "taken", data: { missing: "2.5" } }),
});

fake(refusing, {
  // @ts-expect-error a name that is described with data never comes alone
  order: () => ({ status: "no money" }),
});
