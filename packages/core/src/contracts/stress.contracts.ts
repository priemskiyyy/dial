import type { Equal } from "src/contracts/equal.fixture";
import { stress } from "src/testing";
import type { CallName, Sent, Stress, StressReport } from "src/testing";
import { prints } from "src/utils/prints.fixture";

type Calls = (typeof prints)["~dial"]["calls"];

true satisfies Equal<
  CallName<Calls>,
  "prints.get" | "prints.list" | "prints.order"
>;
true satisfies Equal<CallName, string>;

const plan = stress(prints, {
  answers: () => ({}),
  act: async (api, run) => {
    run satisfies number;

    const { status } = await api.prints.get({ print: `${run}` });

    return status;
  },
  check: ({ results, sent, done }) => {
    true satisfies Equal<
      typeof results,
      ("ok" | "not found" | "unavailable")[]
    >;
    sent satisfies Sent<Calls>[];
    done satisfies Sent<Calls>[];
  },
  client: { limit: undefined, timeout: "1s", tries: 1 },
  troubles: { "too busy": 0.5, broken: 0 },
});

(await plan.run()) satisfies StressReport<Calls>;
await plan.run({ times: 1, atOnce: 1, seed: "a" });

const count = (report: StressReport<Calls>) => {
  const { "prints.get": counts, ...others } = report.answers;

  counts satisfies { [answer: string]: number } | undefined;
  others["prints.order"]?.["ok"] satisfies number | undefined;

  // @ts-expect-error a call that is not there
  return report.answers["prints.cancel"];
};

count satisfies (report: StressReport<Calls>) => unknown;

const orders = stress(
  { prints, letters: prints },
  {
    answers: () => ({ prints: {}, letters: { prints: {} } }),
    act: async ({ prints: first, letters }) => {
      await first.prints.get({ print: "1" });
      await letters.prints.get({ print: "2" });
    },
    check: ({ sent }) => {
      sent satisfies Sent<{ prints: Calls; letters: Calls }>[];
    },
    client: { tries: 1 },
  },
);

// Written down before it is used, it says what the code gets.
const named: Stress<
  { prints: Calls },
  Promise<void>,
  { prints: typeof prints }
> = {
  answers: () => ({}),
  act: async (apis) => {
    await apis.prints.prints.get({ print: "1" });
  },
};

stress({ prints }, named);

const { answers: heard } = await orders.run();

heard["letters.prints.get"] satisfies { [answer: string]: number } | undefined;

stress(prints, {
  answers: () => ({}),
  act: () => {},
  // @ts-expect-error a trouble that nobody has
  troubles: { "on holiday": 1 },
});

stress(prints, {
  answers: () => ({}),
  act: () => {},
  // @ts-expect-error the secret has no place in a stress
  client: { auth: () => {} },
});

// @ts-expect-error nobody knows what to run
({ answers: () => ({}) }) satisfies Stress<Calls>;
