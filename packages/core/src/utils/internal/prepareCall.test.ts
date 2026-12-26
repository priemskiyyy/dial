import { call, DialError } from "src/index";
import type { RuntimeCall } from "src/types/internal/RuntimeCall";
import { catchError } from "src/utils/catchError.fixture";
import { prepareCall } from "src/utils/internal/prepareCall";
import { expect, test } from "vitest";
import { z } from "zod";

const output = z.null();

const prepare = (
  one: RuntimeCall,
  input: { [name: string]: unknown } = {},
  key?: string,
) =>
  prepareCall({
    path: ["prints", "get"],
    name: "prints.get",
    title: "x.test: prints.get",
    call: one,
    url: "https://x.test/v1",
    input,
    key,
    signal: undefined,
    keep: (given) => given,
  });

const expectRefusal = async (asked: Promise<unknown>, reason: string) => {
  const error = await catchError(asked);

  expect(error).toBeInstanceOf(DialError);
  expect(error).toMatchObject({ because: "wrong input" });
  expect(error.message).toContain(reason);
};

test("names stand where letters, digits and underscores end", async () => {
  const find = call("GET /a/:one/b/:two_2.json?full=1", {
    input: z.object({ q: z.string().optional() }),
    output,
  });

  expect(await prepare(find, { one: "x/y", two_2: "ü ?#" })).toMatchObject({
    address: "https://x.test/v1/a/x%2Fy/b/%C3%BC%20%3F%23.json?full=1",
    body: undefined,
    page: null,
  });
  expect(
    await prepare(find, { one: "1", two_2: "2", q: "a&b=c" }),
  ).toMatchObject({
    address: "https://x.test/v1/a/1/b/2.json?full=1&q=a%26b%3Dc",
  });
});

test.each<[string, unknown]>([
  ["nothing at all", null],
  ["a list", [{ id: "1" }]],
  ["a text", "1"],
])("%s is no input, whatever the types were told", async (_name, given) => {
  const reason = "takes the fields of an object";

  for (const one of [
    call("GET /a", { output }),
    call("GET /a/:id", { output }),
    call("POST /a", { input: z.object({}), output }),
  ]) {
    // @ts-expect-error it came as JSON, and somebody said that it is fine
    await expectRefusal(prepare(one, given), reason);
  }
});

test("two names can stand in one part of the path", async () => {
  const at = call("GET /forecast/:lat,:lng/:a.:b_2-:c", { output });
  const names = { lat: "1.5", lng: "-2", a: "x", b_2: "y", c: "z" };

  expect(await prepare(at, names)).toMatchObject({
    address: "https://x.test/v1/forecast/1.5,-2/x.y-z",
  });
});

test("a colon behind a letter or a digit is only a colon, as Google writes them", async () => {
  const send = call("POST /projects/:project/messages:send", { output });
  const ask = call("POST /models/:model:generate", { output });

  expect(await prepare(send, { project: "1" })).toMatchObject({
    address: "https://x.test/v1/projects/1/messages:send",
  });
  expect(await prepare(ask, { model: "a:b" })).toMatchObject({
    address: "https://x.test/v1/models/a%3Ab:generate",
  });
});

test.each([
  [".."],
  ["."],
  ["../admin"],
  ["a/../../admin"],
  ["a\\..\\admin"],
  ["a/."],
  [""],
  ["\ud800"],
  [undefined],
  [null],
  [7],
  [["a"]],
])("%j is no part of a path", async (value) => {
  await expectRefusal(
    prepare(call("GET /a/:one", { output }), { one: value }),
    "needs `one`",
  );
});

test.each([["..."], ["a..b"], ["..a"], ["%2e%2e"], ["1/2"], ["\u{1f600}"]])(
  "%j is one",
  async (value) => {
    const { address } = await prepare(call("GET /a/:one", { output }), {
      one: value,
    });

    expect(new URL(address).pathname.split("/")).toHaveLength(4);
    expect(decodeURIComponent(new URL(address).pathname)).toBe(
      `/v1/a/${value}`,
    );
  },
);

test("a schema sees only its own fields, and what it makes of them is sent", async () => {
  const cancel = call("POST /prints/:print/cancel", {
    input: z.strictObject({
      why: z.string().trim(),
      times: z.number().default(1),
    }),
    output,
  });

  expect(await prepare(cancel, { print: "1", why: " x " })).toMatchObject({
    address: "https://x.test/v1/prints/1/cancel",
    body: '{"why":"x","times":1}',
  });
  await expectRefusal(
    prepare(cancel, { print: "1", why: 1 }),
    "prints.get was given a wrong input: why:",
  );
});

test("nothing is left of what is undefined, also no question mark", async () => {
  const list = call("GET /prints", {
    input: z.object({
      after: z.string().optional(),
      size: z.union([z.number(), z.bigint()]).optional(),
      all: z.boolean().optional(),
    }),
    output,
  });

  expect(await prepare(list, { after: undefined })).toMatchObject({
    address: "https://x.test/v1/prints",
  });
  expect(await prepare(list, { after: "", size: 0, all: false })).toMatchObject(
    {
      address: "https://x.test/v1/prints?after=&size=0&all=false",
    },
  );
});

test("a list stands there once for each of its values, as in every form", async () => {
  const list = call("GET /prints", {
    input: z.object({
      state: z.array(z.string()).optional(),
      "expand[]": z.array(z.union([z.string(), z.number()])).optional(),
    }),
    output,
  });

  expect(
    await prepare(list, { state: ["SENT", "a&b"], "expand[]": ["x", 1] }),
  ).toMatchObject({
    address:
      "https://x.test/v1/prints?state=SENT&state=a%26b&expand%5B%5D=x&expand%5B%5D=1",
  });
});

test("an empty list is refused, as they would take it for no filter at all", async () => {
  const list = call("GET /prints", {
    input: z.object({ state: z.array(z.string()) }),
    output,
  });

  await expectRefusal(prepare(list, { state: [] }), "cannot send `state`");
});

test("a form is a body with the spelling of an address", async () => {
  const refund = call("POST /refunds/:charge", {
    body: "form",
    input: z.object({
      amount: z.number().optional(),
      "metadata[job]": z.string(),
      "expand[]": z.array(z.string()).optional(),
      reason: z.string().optional(),
    }),
    output,
  });

  expect(
    await prepare(refund, {
      charge: "ch_1",
      amount: 100,
      "metadata[job]": "ü & 1",
      "expand[]": ["a", "b"],
    }),
  ).toMatchObject({
    address: "https://x.test/v1/refunds/ch_1",
    body: "amount=100&metadata%5Bjob%5D=%C3%BC+%26+1&expand%5B%5D=a&expand%5B%5D=b",
  });
});

test("a value without one spelling in an address or a form is refused, also when the types were wrong", async () => {
  const list: RuntimeCall = {
    ...call("GET /prints", { output }),
    input: z.object({ x: z.unknown() }),
  };

  const form: RuntimeCall = { ...list, route: "POST /prints", body: "form" };

  for (const x of [
    { a: 1 },
    null,
    new Date(0),
    Symbol("x"),
    [["a"]],
    [undefined],
    ["a", { b: 1 }],
  ]) {
    await expectRefusal(prepare(list, { x }), "cannot send `x`");
    await expectRefusal(prepare(form, { x }), "cannot send `x`");
  }

  const strange: RuntimeCall = {
    ...list,
    input: z.unknown().transform(() => []),
  };

  await expectRefusal(prepare(strange), "takes the fields of an object");
});

test("a body is what the schema gave back, whatever that is", async () => {
  const add = call("PUT /prints", {
    input: z.object({ at: z.date(), text: z.string().optional() }),
    output,
  });

  expect(await prepare(add, { at: new Date(0) })).toMatchObject({
    body: '{"at":"1970-01-01T00:00:00.000Z"}',
  });
});

test("a number that is none is no word for anybody", async () => {
  // Zod refuses these by itself, and others do not.
  const input = z.object({
    amount: z.custom<number | number[]>(() => true),
  });

  for (const amount of [NaN, Infinity, [1, -Infinity]]) {
    for (const one of [
      call("GET /prints", { input, output }),
      call("POST /prints", { input, output, body: "form" }),
    ]) {
      await expectRefusal(prepare(one, { amount }), "cannot send `amount`");
    }
  }
});

test("a body that no JSON can carry is refused, and not half sent", async () => {
  const pay = call("POST /pay", {
    input: z.object({ amount: z.any() }),
    output,
  });

  await expectRefusal(
    prepare(pay, { amount: 5n }),
    "prints.get cannot send this as JSON:",
  );

  const endless: { [name: string]: unknown } = {};

  endless["self"] = [endless];

  await expectRefusal(
    prepare(pay, { amount: endless }),
    "prints.get cannot send this as JSON:",
  );
});

test("an input that holds itself is fine where nobody sends that part", async () => {
  const row: { [name: string]: unknown } = { print: "a", quote: "Hi" };

  row["order"] = { rows: [row] };

  const get = call("GET /prints/:print", { output });
  const input = z.object({ quote: z.string() });
  const order = call("POST /prints", { input, output });

  expect(await prepare(get, row)).toMatchObject({
    address: "https://x.test/v1/prints/a",
  });
  expect(await prepare(order, row)).toMatchObject({ body: '{"quote":"Hi"}' });
});

test("a name of the path may be a getter", async () => {
  class Print {
    [name: string]: unknown;
    #id = "a";

    get print() {
      return this.#id;
    }
  }

  const get = call("GET /prints/:print", { output });

  expect(await prepare(get, new Print())).toMatchObject({
    address: "https://x.test/v1/prints/a",
  });
});

test.each([
  ["a date that is none", new Date(NaN)],
  ["a gap in a list", ["a", undefined]],
  ["a function in a list", [() => {}]],
  ["a symbol in a list", [Symbol("a")]],
  ["bytes", new Uint8Array(1)],
  ["the bytes of Node, which know how to become JSON", Buffer.from("a")],
])("%s would become something else in JSON", async (_name, what) => {
  const send = call("POST /a", {
    input: z.object({ what: z.any() }),
    output,
  });

  for (const nested of [what, { deep: [what] }]) {
    await expectRefusal(prepare(send, { what: nested }), "would be lost");
  }
});

test("what JSON leaves out of an object, or what makes a text of itself, is fine", async () => {
  const send = call("POST /a", {
    input: z.object({ what: z.any() }),
    output,
  });

  const what = {
    a: undefined,
    b: null,
    c: new URL("https://a.test"),
    d: [null],
  };

  expect(await prepare(send, { what })).toMatchObject({
    body: '{"what":{"b":null,"c":"https://a.test/","d":[null]}}',
  });
});

test("a key that is none would be a second order", async () => {
  const order = call("POST /prints", { output, key: "required" });

  for (const key of [undefined, "", " ", " a", "a ", "a\nb", "schlüssel"]) {
    await expectRefusal(prepare(order, {}, key), "needs a `key`");
  }

  for (const key of ["a", "job 1", "~!:/="]) {
    expect(await prepare(order, {}, key)).toMatchObject({ key });
  }

  // TypeScript refuses a key here, but a wrong one is wrong everywhere.
  await expectRefusal(
    prepare(call("GET /prints", { output }), {}, ""),
    "needs a `key`",
  );
});

test.each([
  ["a set", new Set(["a"])],
  ["a map", new Map([["a", 1]])],
  ["bytes", new Uint8Array([1])],
  ["the fields of a form", new URLSearchParams("a=1")],
  ["a file", new File(["x"], "x.txt")],
  ["a buffer", new ArrayBuffer(1)],
  ["what nobody awaited", Promise.resolve(1)],
  ["no number", Number.NaN],
  ["a number without an end", Number.POSITIVE_INFINITY],
])("%s would be lost in JSON, so it is refused", async (_what, value) => {
  const order = call("POST /x", { input: z.object({ a: z.any() }), output });

  for (const a of [value, { deep: [value] }]) {
    await expect(prepare(order, { a })).rejects.toThrow("would be lost");
  }
});

test("what JSON can say stays as it is", async () => {
  const order = call("POST /x", {
    input: z.object({ a: z.any(), own: z.any() }),
    output,
  });

  class Point {
    x = 1;
  }

  const a = [new Date(0), new URL("https://a.test"), null, -0.5, "", {}, [[]]];
  const own = [new Point(), Object.create(null)];

  expect(await prepare(order, { a, own })).toMatchObject({
    body: '{"a":["1970-01-01T00:00:00.000Z","https://a.test/",null,-0.5,"",{},[[]]],"own":[{"x":1},{}]}',
  });
});
