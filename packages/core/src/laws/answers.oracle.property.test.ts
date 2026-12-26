// The rules of the README, checked by TanStack Oracles over what a company may do to a few calls.
//
// Law: money is spent at most once, whatever the company says and wherever the line is cut. A read is tried again, a write only with a key. What somebody can act on is an answer, and everything else is thrown. Nobody waits for longer than about five seconds, nobody comes back earlier than they were told, and the secret never leaves for another company. A try that gets no secret is not sent, and the call says so.
//
// The company is a script. It takes one act for each request that it hears, so whoever asks once too often also shifts everything that comes after. It may do what was asked for and still say that something broke, which is the case that costs money.
import { inspect } from "node:util";
import { differs, oracleProperty, pass, violation } from "@tanstack/oracles";
import type { Calibration, Observation, Verdict } from "@tanstack/oracles";
import { bearer, call, dial, DialError } from "src/index";
import type { Authenticate, DialOptions, Unavailable } from "src/index";
import { openBooks } from "src/laws/books.fixture";
import type { Heard } from "src/laws/books.fixture";
import { createHistories } from "src/laws/history.fixture";
import type {
  Act,
  History,
  Kind,
  Says,
  Secret,
} from "src/laws/history.fixture";
import { openInMemory } from "src/laws/openInMemory.fixture";
import { openOnSocket } from "src/laws/openOnSocket.fixture";
import { vi } from "vitest";
import { z } from "zod";

// ---- The model. It reads the tables of the README from top to bottom, and knows nothing about Dial.

type Outcome =
  | { status: "ok"; data: { n: number } }
  | { status: "not found" }
  | { thrown: string }
  | { thrown: null; message: string }
  | Unavailable;

type Because = Unavailable["because"];

/** README.md, "What comes back": what each thing that they say means, once and for all. */
const means = {
  "all is well": { status: "ok", data: { n: 5 } },
  "it is created": { status: "ok", data: { n: 5 } },
  "there is no such thing": { status: "not found" },
  "in another shape": { thrown: "changed" },
  "a page for people": { thrown: "changed" },
  "done, without a word": { thrown: "changed" },
  "who are you": { thrown: "refused" },
  "you may not": { thrown: "refused" },
  "ask over there": { thrown: "unexpected" },
  "that is in the way": { thrown: "unexpected" },
  "I am a teapot": { thrown: "unexpected" },
  "something broke": "broken",
  "something behind it broke": "broken",
  "closed for now": "broken",
  "that took too long": "too slow",
  "too many of you": "too busy",
  "nothing, and the line is cut": "offline",
  "nothing, and the line stays open": "too slow",
} satisfies { [Name in Says]: Outcome | Because };

/** README.md, "Order, and pay once". */
const methods = {
  read: { method: "GET", isRepeatable: true },
  replace: { method: "PUT", isRepeatable: true },
  remove: { method: "DELETE", isRepeatable: true },
  add: { method: "POST", isRepeatable: false },
  pay: { method: "POST", isRepeatable: true },
} satisfies { [Name in Kind]: { method: string; isRepeatable: boolean } };

/** docs/trying-again.md, "The waits": "five seconds at most". */
const LONGEST = 5;

/** The seconds that they ask for. After a 429, no time at all counts as one second. */
const findSeconds = ({ asks }: Act) => {
  if (asks === null) {
    return null;
  }

  return Math.max(asks, 1);
};

/** An act, and what it means where it stands. */
type Meant = Act & { meant: Outcome | Because };

/** Only a try that they did not turn away at the door can still be at work when the next one comes. */
const canBeAtWork = ({ says }: Act) => says !== "too many of you";

/** A key that is in the way of its own second try says that the first one is still at work. In any other place it is what the table says. */
const readAct = (kind: Kind, act: Act, before: Act[]): Meant => {
  if (
    act.says === "that is in the way" &&
    kind === "pay" &&
    before.some(canBeAtWork)
  ) {
    return { ...act, meant: "too slow" };
  }

  return { ...act, meant: means[act.says] };
};

const isOver = (act: Meant) => {
  if (typeof act.meant !== "string") {
    return true;
  }

  return (findSeconds(act) ?? 0) > LONGEST;
};

const foretellOutcome = (act: Meant): Outcome => {
  const { meant } = act;

  if (typeof meant !== "string") {
    return meant;
  }

  const seconds = findSeconds(act);

  return {
    status: "unavailable",
    because: meant,
    again: { in: seconds === null ? "1m" : `${seconds}s` },
  };
};

type Range = { from: number; to: number };

/** 200 ms, then 400 ms, each up to a quarter more or less. What they ask for is the least. Too busy is a second when they do not say more. */
const foretellWait = (act: Act, index: number): Range => {
  const seconds =
    findSeconds(act) ?? (act.says === "too many of you" ? 1 : null);

  if (seconds !== null) {
    return { from: seconds * 1_000, to: seconds * 1_250 };
  }

  const wait = 200 * 2 ** index;

  return { from: wait * 0.75, to: wait * 1.25 };
};

/** What they answer who have the secret, when they have none. The call answers it as it is. */
const AWAY: Unavailable = {
  status: "unavailable",
  because: "broken",
  again: { in: "30s" },
};

/** "It runs for every try", as `auth` promises. */
const hasSecret = {
  "is there": true,
  "is fetched": true,
  "is away": false,
  "stays away": false,
} satisfies { [Name in Secret]: boolean };

type ExpectedCall = {
  outcome: Outcome;
  /** Whether a try got no secret, which ends the call. */
  isAway: boolean;
  requests: Heard[];
  waits: Range[];
  acts: Meant[];
};

const ALL_WELL: Act = { says: "all is well", isDone: true, asks: null };

const NOTHING_LEFT: Meant = { ...ALL_WELL, meant: means["all is well"] };

/** Each call takes acts until one is an answer, or asks for too much, or was the last that this call may have. A try without a secret takes no act, as nobody hears of it. */
const expectedCalls = (history: History): ExpectedCall[] => {
  let { acts, secrets } = history;

  return history.calls.map(({ kind, job }) => {
    const { method, isRepeatable } = methods[kind];
    const most = isRepeatable ? history.tries : 1;

    const given = Array.from(
      { length: most },
      (_, at) => hasSecret[secrets[at] ?? "is there"],
    );

    const missing = given.indexOf(false);
    const sent = missing === -1 ? most : missing;

    const offered = Array.from(
      { length: sent },
      (_, at) => acts[at] ?? ALL_WELL,
    );

    const read = offered.map((act, at) =>
      readAct(kind, act, offered.slice(0, at)),
    );

    const last = read.findIndex(isOver);
    const taken = last === -1 ? read : read.slice(0, last + 1);
    const isAway = missing !== -1 && last === -1;

    acts = acts.slice(taken.length);
    secrets = secrets.slice(taken.length + (isAway ? 1 : 0));

    return {
      outcome: isAway ? AWAY : foretellOutcome(taken.at(-1) ?? NOTHING_LEFT),
      isAway,
      requests: taken.map(() => ({
        method,
        key: kind === "pay" ? `job-${job}` : null,
        secret: "Bearer secret",
      })),
      waits: (isAway ? taken : taken.slice(0, -1)).map(foretellWait),
      acts: taken,
    };
  });
};

/** What the company writes into its books for a call. */
const orders = {
  read: () => [],
  replace: () => [],
  remove: () => [],
  add: ({ at }) => [`/add {"n":${at}}`],
  pay: ({ job }) => [`/pay for job-${job}`],
} satisfies { [Name in Kind]: (call: { at: number; job: number }) => string[] };

/** One order for each write that went through, and only one for each key, however often it was asked for. */
const expectedOrders = (history: History) => {
  const expected = expectedCalls(history);

  const went = history.calls.flatMap(({ kind, job }, at) => {
    if (!expected[at]?.acts.some(({ isDone }) => isDone)) {
      return [];
    }

    return orders[kind]({ at, job });
  });

  return [...new Set(went)];
};

const model = (history: History) => ({
  calls: expectedCalls(history),
  orders: expectedOrders(history),
});

// ---- The driver. It is the real `dial()`, asked for one call after the other. Its waits are written down and not waited for.

const output = z.object({ n: z.number() });
const input = z.object({ n: z.number() });

const calls = {
  read: call("GET /read/:n", { output, errors: { 404: "not found" } }),
  replace: call("PUT /replace/:n", { output, errors: { 404: "not found" } }),
  remove: call("DELETE /remove/:n", { output, errors: { 404: "not found" } }),
  add: call("POST /add", { input, output, errors: { 404: "not found" } }),
  pay: call("POST /pay", {
    input,
    output,
    errors: { 404: "not found" },
    key: "required",
  }),
};

const settle = async (asking: Promise<Outcome>): Promise<Outcome> => {
  try {
    return await asking;
  } catch (error) {
    if (error instanceof DialError) {
      return { thrown: error.because };
    }

    return { thrown: null, message: inspect(error) };
  }
};

type Open = typeof openInMemory | typeof openOnSocket;

type Ask = NonNullable<DialOptions["fetch"]>;

type Observe = (checkpoint: string, value: unknown) => void;

/** What an app writes: one secret for each try. */
const createAuth = (secrets: Secret[]): Authenticate => {
  const left = [...secrets];
  const write = bearer("secret");

  const acts = {
    "is there": write,
    "is fetched": async (headers) => {
      await Promise.resolve();

      return write(headers);
    },
    "is away": () => AWAY,
    "stays away": async () => AWAY,
  } satisfies { [Name in Secret]: Authenticate };

  return (headers) => acts[left.shift() ?? "is there"](headers);
};

type Spoil = {
  spoil?: (ask: Ask) => Ask;
  more?: number;
  hush?: (auth: Authenticate) => Authenticate;
};

/** All but `open` is for the calibrations: they make a Dial that is wrong in one way. */
const drive =
  (
    open: Open,
    { spoil = (ask) => ask, more = 0, hush = (auth) => auth }: Spoil = {},
  ) =>
  async (history: History, observe: Observe) => {
    const { tries, chance, acts, secrets, calls: asked } = history;
    const random = vi.spyOn(Math, "random").mockReturnValue(chance);
    const books = openBooks(acts);
    const { heard, orders } = books;
    const company = await open(books);
    let slept: number[] = [];

    const api = dial({
      url: company.url,
      auth: hush(createAuth(secrets)),
      fetch: spoil(company.fetch),
      timeout: company.timeout,
      tries: tries + more,
      sleep: async (milliseconds) => {
        slept.push(milliseconds);
      },
      calls,
    });

    const ask = {
      read: async (n) => api.read({ n: `${n}` }),
      replace: async (n) => api.replace({ n: `${n}` }),
      remove: async (n) => api.remove({ n: `${n}` }),
      add: async (n) => api.add({ n }),
      pay: async (n) => api.pay({ n }, { key: `job-${n}` }),
    } satisfies { [Name in Kind]: (n: number) => Promise<Outcome> };

    try {
      for (const [at, { kind, job }] of asked.entries()) {
        const before = heard.length;

        slept = [];

        observe("outcome", await settle(ask[kind](kind === "add" ? at : job)));
        observe("requests", heard.slice(before));
        observe("waits", slept);
      }
    } finally {
      random.mockRestore();
      await company.close();
    }

    observe("orders", orders);
    observe("strangers", company.strangers);
  };

// ---- The check. After every call: what came back, what the company heard, and how long the waits were. At the end: its books, and what the stranger heard.

const LAWS = {
  outcome: "what comes back",
  requests: "what is asked",
  waits: "how long it waits",
  orders: "nothing that costs money happens twice",
  strangers: "the secret stays with its company",
};

const checkWaits = (seen: unknown, ranges: Range[]) => {
  const { data = [] } = z.array(z.number()).safeParse(seen);

  const isRight = ranges.every(({ from, to }, at) => {
    const wait = data[at] ?? -1;

    return wait >= from && wait <= to;
  });

  if (isRight && data.length === ranges.length) {
    return undefined;
  }

  return violation("waits", "too short, too long, or too many", LAWS.waits, {
    actual: seen,
    expected: ranges,
  });
};

const check = (
  trace: Observation[],
  expected: ReturnType<typeof model>,
): Verdict => {
  const seen = trace.map(({ value }) => value);

  const verdicts = [
    // First, as a request too many also changes every answer after it, and the money is what counts.
    differs("orders", LAWS.orders, seen.at(-2), expected.orders),
    differs("strangers", LAWS.strangers, seen.at(-1), []),
    ...expected.calls.flatMap(({ outcome, requests, waits }, at) => [
      differs("outcome", LAWS.outcome, seen[at * 3], outcome),
      differs("requests", LAWS.requests, seen[at * 3 + 1], requests),
      checkWaits(seen[at * 3 + 2], waits),
    ]),
  ];

  return verdicts.find((verdict) => verdict !== undefined) ?? pass;
};

// ---- The histories worth having, and wrong answers that have to be noticed.

const CUT_BEHIND_THE_ORDER =
  "the line was cut behind an order, and the key saved it";

const NOT_AGAIN = "a write without a key failed, and was not sent again";
const TOO_LONG = "they asked for more time than anybody waits";
const SAME_JOB = "the same job came again after it went through";
const GAVE_UP = "every try was used up";
const STILL_AT_WORK = "a second try met the first one, and came back later";

const NO_SECRET = "nobody had the secret, and nothing was sent";

const NO_SECRET_BEHIND =
  "an order went through, and the next try got no secret";

const STATES = [
  NO_SECRET,
  NO_SECRET_BEHIND,
  CUT_BEHIND_THE_ORDER,
  NOT_AGAIN,
  TOO_LONG,
  SAME_JOB,
  GAVE_UP,
  STILL_AT_WORK,
];

const constructed: { name: string; enters: string[]; build: () => History }[] =
  [
    {
      name: "cut behind the order",
      enters: [CUT_BEHIND_THE_ORDER],
      build: () => ({
        tries: 3,
        secrets: [],
        chance: 0.5,
        calls: [{ kind: "pay", job: 0 }],
        acts: [
          { says: "nothing, and the line is cut", isDone: true, asks: null },
          ALL_WELL,
        ],
      }),
    },
    {
      name: "the first try is still at work",
      enters: [CUT_BEHIND_THE_ORDER, STILL_AT_WORK],
      build: () => ({
        tries: 3,
        secrets: [],
        chance: 0.5,
        calls: [{ kind: "pay", job: 0 }],
        acts: [
          { says: "nothing, and the line is cut", isDone: true, asks: null },
          { says: "that is in the way", isDone: false, asks: null },
          ALL_WELL,
        ],
      }),
    },
    {
      name: "a write without a key",
      enters: [NOT_AGAIN],
      build: () => ({
        tries: 3,
        secrets: [],
        chance: 0.5,
        calls: [{ kind: "add", job: 0 }],
        acts: [{ says: "something broke", isDone: true, asks: null }],
      }),
    },
    {
      name: "come back in six seconds",
      enters: [TOO_LONG],
      build: () => ({
        tries: 3,
        secrets: [],
        chance: 0.5,
        calls: [{ kind: "read", job: 0 }],
        acts: [{ says: "too many of you", isDone: false, asks: 6 }],
      }),
    },
    {
      name: "a job runs again",
      enters: [SAME_JOB],
      build: () => ({
        tries: 1,
        secrets: [],
        chance: 0,
        calls: [
          { kind: "pay", job: 1 },
          { kind: "pay", job: 1 },
        ],
        acts: [{ says: "something broke", isDone: true, asks: null }],
      }),
    },
    {
      name: "no secret for the second try of an order",
      enters: [NO_SECRET_BEHIND],
      build: () => ({
        tries: 3,
        secrets: ["is fetched", "stays away"],
        chance: 0.5,
        calls: [
          { kind: "pay", job: 0 },
          { kind: "pay", job: 0 },
        ],
        acts: [
          { says: "nothing, and the line is cut", isDone: true, asks: null },
          ALL_WELL,
        ],
      }),
    },
    {
      name: "no secret at all",
      enters: [NO_SECRET],
      build: () => ({
        tries: 3,
        secrets: ["is away"],
        chance: 0.5,
        calls: [{ kind: "read", job: 0 }],
        acts: [],
      }),
    },
    {
      name: "sent to somebody else",
      enters: [],
      build: () => ({
        tries: 3,
        secrets: [],
        chance: 0.5,
        calls: [{ kind: "pay", job: 0 }],
        acts: [{ says: "ask over there", isDone: false, asks: null }],
      }),
    },
    {
      name: "broken for good",
      enters: [GAVE_UP],
      build: () => ({
        tries: 3,
        secrets: [],
        chance: 0.5,
        calls: [{ kind: "read", job: 0 }],
        acts: Array.from({ length: 3 }, () => ({
          says: "closed for now",
          isDone: false,
          asks: 5,
        })),
      }),
    },
  ];

const getEntered = (
  states: { state: string; isEntered: boolean }[],
): string[] =>
  states.flatMap(({ state, isEntered }) => {
    if (!isEntered) {
      return [];
    }

    return [state];
  });

const isFailure = ({ meant }: Meant) => typeof meant === "string";

const isPaidFor = (acts: Act[]) => acts.some(({ isDone }) => isDone);

/** Which of the states each call of a history enters. */
const reached = (history: History) => {
  const { tries } = history;

  const expected = expectedCalls(history);

  const all = history.calls.map((one, at) => ({
    ...one,
    acts: expected[at]?.acts ?? [],
    isAway: expected[at]?.isAway === true,
  }));

  return all.flatMap(({ kind, job, acts, isAway }, at) => {
    const last = acts.at(-1) ?? NOTHING_LEFT;

    const isKnown = all
      .slice(0, at)
      .some(
        (one) => one.kind === "pay" && one.job === job && isPaidFor(one.acts),
      );

    return getEntered([
      { state: NO_SECRET, isEntered: isAway && acts.length === 0 },
      {
        state: NO_SECRET_BEHIND,
        isEntered: kind === "pay" && isAway && isPaidFor(acts),
      },
      {
        state: CUT_BEHIND_THE_ORDER,
        isEntered: kind === "pay" && isPaidFor(acts.slice(0, -1)),
      },
      {
        state: NOT_AGAIN,
        isEntered: kind === "add" && isFailure(last) && isPaidFor(acts),
      },
      {
        state: TOO_LONG,
        isEntered: isFailure(last) && (findSeconds(last) ?? 0) > LONGEST,
      },
      { state: SAME_JOB, isEntered: kind === "pay" && isKnown },
      {
        state: STILL_AT_WORK,
        isEntered: acts
          .slice(0, -1)
          .some(({ says }) => says === "that is in the way"),
      },
      {
        state: GAVE_UP,
        isEntered: kind !== "add" && isFailure(last) && acts.length === tries,
      },
    ]);
  });
};

// ---- Seven Dials that are wrong in one way each.

const without =
  (header: string) =>
  (ask: Ask): Ask =>
  async (address, { headers, ...request }) => {
    const left = new Headers(headers);

    left.delete(header);

    return ask(address, { ...request, headers: left });
  };

const askingTwice =
  (ask: Ask): Ask =>
  async (address, { body, ...request }) => {
    // A body that can be sent once has to be read before, or this could not even be wrong.
    const text = await new Response(body ?? null).text();

    const again = {
      ...request,
      ...(request.method === "GET" ? {} : { body: text }),
    };

    const first = await ask(address, again);

    if (first.status < 500) {
      return first;
    }

    return ask(address, again);
  };

const following =
  (ask: Ask): Ask =>
  async (address, request) =>
    ask(address, { ...request, redirect: "follow" });

/** Forgets what `auth` said, and so goes on without a secret. */
const notListening =
  (auth: Authenticate): Authenticate =>
  async (headers) => {
    await auth(headers);
  };

const calibrate = (open: Open): Calibration<History, History>[] => [
  {
    name: "the key is lost on the way",
    law: LAWS.orders,
    history: { constructed: "cut behind the order" },
    driver: drive(open, { spoil: without("idempotency-key") }),
  },
  {
    name: "a client that sends a failed write again",
    law: LAWS.orders,
    history: { constructed: "a write without a key" },
    driver: drive(open, { spoil: askingTwice }),
  },
  {
    name: "a client that follows a redirect",
    law: LAWS.strangers,
    history: { constructed: "sent to somebody else" },
    driver: drive(open, { spoil: following }),
  },
  {
    name: "the secret is lost on the way",
    law: LAWS.requests,
    history: { constructed: "a job runs again" },
    driver: drive(open, { spoil: without("authorization") }),
  },
  {
    name: "sent without a secret",
    law: LAWS.outcome,
    history: { constructed: "no secret at all" },
    driver: drive(open, { hush: notListening }),
  },
  {
    name: "one try too many",
    law: LAWS.outcome,
    history: { constructed: "broken for good" },
    driver: drive(open, { more: 1 }),
  },
  {
    name: "somebody waits for six seconds",
    law: LAWS.waits,
    history: { constructed: "come back in six seconds" },
    corrupt: (trace) =>
      trace.map(({ checkpoint, value }) => ({
        checkpoint,
        value: checkpoint === "waits" ? [6_000] : value,
      })),
  },
];

const statement =
  "Whatever a company says, and wherever the line is cut: an order is placed at most once, a read is tried again and a write only with a key, every answer is the one of the tables, no wait is longer than about five seconds or shorter than they asked for, a try without a secret is not sent, and nobody else ever hears of it.";

const authority =
  "README.md (What comes back; Order, and pay once), docs/trying-again.md (The key, The waits) and docs/secrets.md (Where it goes). The promise of `Authenticate` for a try without a secret.";

oracleProperty({
  id: "dial.answers",
  law: {
    statement,
    authority,
    limits:
      "One call after the other. The transport is a function and no socket, which the second property adds. `Retry-After` as a date, a signal and the limit have tests of their own.",
  },
  owns: [
    "src/utils/internal/createSender.ts",
    "src/utils/internal/createCallers.ts",
    "src/utils/internal/decideWait.ts",
    "src/utils/internal/judgeStatus.ts",
  ],
  histories: {
    arbitrary: createHistories(["nothing, and the line stays open"]),
    runs: 1_000,
    fixedSeeds: [20261224],
    states: [...STATES],
    constructed,
  },
  model,
  reached,
  driver: drive(openInMemory),
  check: (_history, trace, expected) => check([...trace], expected),
  calibrations: calibrate(openInMemory),
});

oracleProperty({
  id: "dial.answers.socket",
  law: {
    statement,
    authority,
    limits:
      "The same law with the `fetch` of Node and a server on this machine. Here nobody stays silent, as that costs the time of a real timeout. `socket.integration.test.ts` has that case.",
  },
  owns: [
    "src/utils/internal/createSender.ts",
    "src/utils/internal/createCallers.ts",
    "src/utils/internal/decideWait.ts",
    "src/utils/internal/judgeStatus.ts",
  ],
  histories: {
    arbitrary: createHistories([]),
    runs: 150,
    fixedSeeds: [20261224],
    states: [...STATES],
    constructed,
  },
  model,
  reached,
  driver: drive(openOnSocket),
  check: (_history, trace, expected) => check([...trace], expected),
  calibrations: calibrate(openOnSocket),
});
