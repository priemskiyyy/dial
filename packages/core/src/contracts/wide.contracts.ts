import { call, dial, pages } from "src/index";
import type {
  Answer,
  Call,
  CallArguments,
  Caller,
  CallInput,
  CallTree,
  Dial,
  Route,
} from "src/index";
import type { Equal } from "src/contracts/equal.fixture";
import { attack, fake, stress } from "src/testing";
import { z } from "zod";

// What becomes of a call when its description is less exact than usual: one of two, any field, any path, any API.

const Print = z.object({ id: z.string() });
const url = "https://api.prints.test/v1";

const old = call("GET /v1/prints/:print", {
  output: Print,
  errors: { 404: "not found" },
});

const fresh = call("GET /v2/prints/:print", {
  output: Print,
  errors: { 404: "not found", 410: "gone" },
});

// One of two calls has the answers of both.
const isFresh = Date.now() % 2 === 0;
const either = dial({ url, calls: { get: isFresh ? fresh : old } });

true satisfies Equal<
  Answer<typeof fresh | typeof old>["status"],
  "ok" | "not found" | "gone" | "unavailable"
>;

const asked = either.get({ print: "1" });

true satisfies Equal<
  Awaited<typeof asked>["status"],
  "ok" | "not found" | "gone" | "unavailable"
>;

fake(either, { get: () => ({ status: "gone" }) });

// Nobody knows which of the two it is, so it takes only what fits both.
const PerPage = z.object({ next: z.string().nullable() });
const paged = pages(call("GET /old", { output: PerPage }), ({ next }) => next);

const both = dial({
  url,
  calls: {
    pay: isFresh
      ? call("POST /new", {
          input: z.object({ total: z.number() }),
          output: Print,
        })
      : call("POST /old", {
          input: z.object({ cents: z.number() }),
          output: Print,
        }),
    start: isFresh
      ? call("POST /new", {
          input: z.object({ total: z.number() }),
          output: Print,
        })
      : call("POST /old", { output: Print }),
    list: isFresh ? call("GET /new", { output: PerPage }) : paged,
  },
});

await both.pay({ total: 1, cents: 100 });
await both.start({ total: 1 });
await both.list();

// @ts-expect-error the new one takes another field
await both.pay({ cents: 100 });

// @ts-expect-error the new one takes a field
await both.start();

// @ts-expect-error the new one has no pages
both.list.all();

fake(both, {
  // @ts-expect-error nor does a fake of it know which one is wanted
  list: (_input, { page }) => ({ next: page }),
});

const wide = dial({
  url,
  calls: {
    loose: call("GET /loose", {
      output: z.looseObject({ id: z.string() }),
    }),
    anything: call("GET /anything", { output: z.any() }),
    record: call("GET /record", { output: z.record(z.string(), z.number()) }),
    named: call("GET /named", {
      output: z.looseObject({ status: z.string() }),
    }),
    search: call("GET /search", {
      input: z.union([
        z.object({ email: z.string().optional() }),
        z.object({ phone: z.string().optional() }),
      ]),
      output: Print,
    }),
    empty: call("PUT /empty/:id", { input: z.object({}), output: Print }),
    nothing: call("POST /nothing", { input: z.object({}), output: Print }),
    extra: call("POST /extra/:id", {
      input: z.record(z.string(), z.unknown()),
      output: Print,
    }),
  },
});

// Data that may have any field is still data.
fake(wide, {
  loose: () => ({ id: "1", more: 2 }),
  anything: () => 5,
  record: () => ({ a: 1 }),
  named: () => ({ status: "ok", data: { status: "SENT" } }),
});

fake(wide, {
  // @ts-expect-error a field that is named `status` could be an answer
  named: () => ({ status: "SENT" }),
});

// An input with nothing in common, with nothing at all, and with anything.
await wide.search({ email: "me@x.test" });
await wide.search({ phone: "1" });
await wide.search();
await wide.empty({ id: "1" });
await wide.nothing();
await wide.extra({ id: "1", more: 2 });

// @ts-expect-error neither of the two has this field
await wide.search({ fax: "1" });

// @ts-expect-error the name in the path is still needed
await wide.empty();

// @ts-expect-error there is no field to pass
await wide.nothing({ id: "1" });

call("POST /carts/:cart", {
  // @ts-expect-error nobody could pass the name in the path, as every field is a number
  input: z.record(z.string(), z.number()),
  output: Print,
});

// @ts-expect-error a list that nobody may change is a list too
call("POST /tags", { input: z.array(z.string()).readonly(), output: Print });

// A path that is only known while the program runs has no names.
const describe = (path: `/${string}`) =>
  call(`GET ${path}`, { output: Print, errors: { 404: "not found" } });

const open = (route: Route) =>
  dial({
    url,
    calls: {
      some: describe("/prints/:print"),
      any: call(route, { output: Print }),
    },
  });

const lost = open("GET /prints/:print");

// @ts-expect-error nobody knows which names it has
await lost.some({ print: "1" });

// @ts-expect-error so nobody can leave them out either
await lost.some();

// @ts-expect-error nor of any route
await lost.any({ print: "1" });

// A helper keeps them, when it keeps the path.
const keep = <const Path extends string>(path: Path) =>
  call(`GET /${path}`, { output: Print });

const behind = (path: string) => call(`GET /v1/${path}`, { output: Print });

const under = (folder: string) =>
  call(`GET /${folder}/prints/:print`, { output: Print });

const kept = dial({
  url,
  calls: {
    some: keep("prints/:print"),
    under: under("eu"),
    lost: behind("prints/:print"),
  },
});

// @ts-expect-error this one forgot them, although it begins with a folder
await kept.lost({ print: "1" });

// @ts-expect-error so nobody can leave them out either
await kept.lost();

await kept.some({ print: "1" });
await kept.under({ print: "1" });

true satisfies Equal<
  CallInput<(typeof kept)["~dial"]["calls"]["some"]>,
  { print: string }
>;

// Any API: how it was described is there, and its calls are not known.
const readUrl = (api: Dial) => api["~dial"].url;

readUrl(either);
readUrl(wide);

const annotated: CallTree = { prints: { get: old } };
const unknown = dial({ url, calls: annotated });

// @ts-expect-error nobody knows which calls there are
unknown.prints.get({ print: "1" });

// A test helper for any API.
export const testAny = async <T extends CallTree>(api: Dial<T>) => {
  const { sent } = fake(api, {});

  await attack(api, {
    answers: () => ({}),
    act: async () => 1,
    check: () => {},
  });

  const plan = stress(api, { answers: () => ({}), act: async () => 1 });

  await plan.run();

  return sent;
};

await testAny(wide);

// A helper for any call does not find out by itself which one it gets.
const ask = async <C extends Call>(
  caller: Caller<C>,
  ...given: CallArguments<C>
) => caller(...given);

const calls = {
  pay: call("POST /prints/:print/pay", { output: Print, key: "required" }),
};

const { pay } = dial({ url, calls });

await ask<typeof calls.pay>(pay, { print: "1" }, { key: "job-1" });

// @ts-expect-error so it has to be told
await ask(pay, { print: "1" }, { key: "job-1" });

// One that knows nothing of Dial does find out.
const askPlain = async <Given extends unknown[], Told>(
  caller: (...given: Given) => Promise<Told>,
  ...given: Given
) => caller(...given);

(await askPlain(pay, { print: "1" }, { key: "job-1" })) satisfies Answer<
  typeof calls.pay
>;
