import { call, dial } from "src/index";
import type { Answer, CallTree, Dial } from "src/index";
import type { Equal } from "src/contracts/equal.fixture";
import { fake } from "src/testing";
import type { FakeAnswers } from "src/testing";
import { prints } from "src/utils/prints.fixture";
import { z } from "zod";

const print: Extract<
  Answer<(typeof prints)["~dial"]["calls"]["prints"]["get"]>,
  { status: "ok" }
>["data"] = {
  id: "print-1",
  state: "SENT",
  price: { amount: 1, currency: "EUR" },
};

fake(prints, {});
fake(prints, { prints: { get: () => print } });
fake(prints, { prints: { get: async () => print } });
fake(prints, { prints: { get: () => ({ status: "ok", data: print }) } });
fake(prints, {
  prints: { get: () => ({ status: "ok", data: print, headers: { a: "b" } }) },
});

const headers: { a: string } | undefined = undefined;

fake(prints, {
  prints: { get: () => ({ status: "ok", data: print, headers }) },
});

fake(prints, {
  prints: {
    // @ts-expect-error a header is a text
    get: () => ({ status: "ok", data: print, headers: { a: 1 } }),
  },
});
fake(prints, {
  prints: {
    get: ({ print: id }) => {
      if (id === "none") {
        return { status: "not found" };
      }

      return print;
    },
    list: (_input, { page }) => ({
      prints: [],
      next: page === null ? "?page=2" : null,
    }),
    order: (_input, { key }) => ({ ...print, id: key.toUpperCase() }),
  },
});

const usual = { get: () => print };

// A helper of a test may leave out what it does not have.
fake(prints, { prints: undefined });
fake(prints, { prints: { ...usual, list: undefined } });

// Several companies that one piece of code needs.
const both = fake(
  { prints, letters: prints },
  { letters: { prints: usual }, prints: {} },
);

true satisfies Equal<
  (typeof both.sent)[number]["call"],
  | "prints.prints.get"
  | "prints.prints.list"
  | "prints.prints.order"
  | "letters.prints.get"
  | "letters.prints.list"
  | "letters.prints.order"
>;
both.api satisfies { prints: typeof prints; letters: typeof prints };

// Beside the calls of an API there may be something of your own. No fake has it.
const own = { ...prints, count: async () => 1 };

fake(own, {}).api satisfies typeof prints;
fake({ own }, {}).api.own.prints.get satisfies typeof prints.prints.get;

// @ts-expect-error so nobody can call it there
fake(own, {}).api.count();

// @ts-expect-error and not among several either
fake({ own }, {}).api.own.count();

// @ts-expect-error a company that is not there
fake({ prints }, { letters: {} });

// @ts-expect-error something that nobody described
fake({ prints, letters: { get: () => print } }, {});

// A helper for any API hands it on.
const fakeAny = <T extends CallTree>(api: Dial<T>, answers: FakeAnswers<T>) =>
  fake(api, answers).api;

fakeAny(prints, { prints: usual }) satisfies typeof prints;

// And inside of it, the fake is one of the same calls.
const askAny = <T extends CallTree, Told>(
  api: Dial<T>,
  answers: FakeAnswers<T>,
  ask: (api: Dial<T>) => Told,
) => ask(fake(api, answers).api);

await askAny(prints, { prints: usual }, async (api) =>
  api.prints.get({ print: "1" }),
);

fake(prints, {
  prints: {
    // @ts-expect-error an answer of another call
    get: () => ({ status: "no money" }),
  },
});

fake(prints, {
  prints: {
    // @ts-expect-error nobody knows when to ask again
    get: () => ({ status: "unavailable", because: "offline" }),
  },
});

fake(prints, {
  prints: {
    // @ts-expect-error a call that is not there
    cancel: () => print,
  },
});

fake(prints, {
  prints: {
    // @ts-expect-error only a call with pages is asked for one
    get: (_input, { page }) => ({ ...print, id: `${page}` }),
  },
});

const jobs = dial({
  url: "https://api.jobs.test",
  calls: {
    get: call("GET /jobs/:job", {
      output: z.object({ status: z.enum(["ok", "failed"]) }),
    }),
  },
});

fake(jobs, { get: () => ({ status: "ok", data: { status: "failed" } }) });

// @ts-expect-error data with a status of its own looks like an answer, so it has to say which one it is
fake(jobs, { get: () => ({ status: "failed" }) });

fake(prints, {
  prints: {
    // @ts-expect-error an answer is what a function returns
    get: print,
  },
});

/** Many apps hold their APIs in a class. Spread, it is as good as an object. */
class Services {
  prints = prints;
  jobs = jobs;
}

fake({ ...new Services() }, { prints: { prints: { get: () => print } } });

// @ts-expect-error TypeScript takes a class or an interface only where it knows every name
fake(new Services(), { prints: { prints: { get: () => print } } });

// Where a call describes headers, its fake says them, as texts.
const uploads = dial({
  url: "https://files.test",
  calls: {
    open: call("POST /uploads", {
      output: z.null(),
      headers: z.object({
        location: z.string(),
        "x-parts": z.coerce.number(),
        "x-state": z.enum(["open", "closed"]).optional(),
      }),
    }),
  },
});

const location = "https://files.test/1";

fake(uploads, {
  open: () => ({
    status: "ok",
    data: null,
    headers: { location, "x-parts": "2", "x-other": "1" },
  }),
});

fake(uploads, {
  // @ts-expect-error one of them is missing
  open: () => ({
    status: "ok",
    data: null,
    headers: { location },
  }),
});

fake(uploads, {
  // @ts-expect-error they are never a number on the wire
  open: () => ({
    status: "ok",
    data: null,
    headers: { location, "x-parts": 2 },
  }),
});

fake(uploads, {
  // @ts-expect-error a state that is none
  open: () => ({
    status: "ok",
    data: null,
    headers: { location, "x-parts": "2", "x-state": "gone" },
  }),
});

fake(uploads, {
  // @ts-expect-error the data alone are not everything
  open: () => null,
});
