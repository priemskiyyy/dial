import { type } from "arktype";
import { Schema } from "effect";
import { call, dial, pages } from "src/index";
import type { StandardSchema, Unavailable } from "src/index";
import { fake } from "src/testing";
import { json } from "src/utils/json.fixture";
import * as v from "valibot";
import { expect, test } from "vitest";
import * as z4 from "zod";
import * as z3 from "zod-3";

// The same call in every schema library that we promise. Whether the types arrive is checked by the compiler: each `list` has to fit `List`.

type Print = { id: string; amount: number };

type List = (input: { of: string; state?: string | undefined }) => Promise<
  | {
      status: "ok";
      data: { prints: Iterable<Print>; next: string | null };
    }
  | Unavailable
>;

const good = { prints: [{ id: "1", amount: 2 }], next: null };

const line = {
  url: "https://x.test",
  fetch: async (address: string) => {
    if (address.endsWith("?state=WRONG")) {
      return json({ prints: [{ id: "1", amount: "2" }], next: null });
    }

    return json(good);
  },
};

const lists: [name: string, List][] = [
  [
    "Zod 4",
    dial({
      ...line,
      calls: {
        list: pages(
          call("GET /p/:of", {
            input: z4.object({ state: z4.string().optional() }),
            output: z4.object({
              prints: z4.array(
                z4.object({ id: z4.string(), amount: z4.number() }),
              ),
              next: z4.string().nullable(),
            }),
          }),
          ({ next }) => next,
        ),
      },
    }).list,
  ],
  [
    "Zod 3",
    dial({
      ...line,
      calls: {
        list: pages(
          call("GET /p/:of", {
            input: z3.object({ state: z3.string().optional() }),
            output: z3.object({
              prints: z3.array(
                z3.object({ id: z3.string(), amount: z3.number() }),
              ),
              next: z3.string().nullable(),
            }),
          }),
          ({ next }) => next,
        ),
      },
    }).list,
  ],
  [
    "Valibot",
    dial({
      ...line,
      calls: {
        list: pages(
          call("GET /p/:of", {
            input: v.object({ state: v.optional(v.string()) }),
            output: v.object({
              prints: v.array(v.object({ id: v.string(), amount: v.number() })),
              next: v.nullable(v.string()),
            }),
          }),
          ({ next }) => next,
        ),
      },
    }).list,
  ],
  [
    "ArkType",
    dial({
      ...line,
      calls: {
        list: pages(
          call("GET /p/:of", {
            input: type({ "state?": "string | undefined" }),
            output: type({
              prints: type({ id: "string", amount: "number" }).array(),
              next: "string | null",
            }),
          }),
          ({ next }) => next,
        ),
      },
    }).list,
  ],
  [
    "Effect Schema",
    dial({
      ...line,
      calls: {
        list: pages(
          call("GET /p/:of", {
            input: Schema.toStandardSchemaV1(
              Schema.Struct({ state: Schema.optional(Schema.String) }),
            ),
            output: Schema.toStandardSchemaV1(
              Schema.Struct({
                prints: Schema.Array(
                  Schema.Struct({ id: Schema.String, amount: Schema.Finite }),
                ),
                next: Schema.NullOr(Schema.String),
              }),
            ),
          }),
          ({ next }) => next,
        ),
      },
    }).list,
  ],
];

test.each(lists)("%s", async (_name, list) => {
  expect(await list({ of: "me", state: "SENT" })).toEqual({
    status: "ok",
    data: good,
  });
  await expect(list({ of: "me", state: "WRONG" })).rejects.toThrow(
    "list answered in another shape: prints.0.amount: ",
  );
  // @ts-expect-error a state is a text
  await expect(list({ of: "me", state: 1 })).rejects.toThrow(
    "list was given a wrong input: state: ",
  );
});

const createEmpty = <Output extends StandardSchema>(output: Output) =>
  dial({
    url: "https://x.test",
    fetch: async () => new Response(null, { status: 204 }),
    calls: { cancel: call("DELETE /x", { output }) },
  });

test.each([
  ["Zod 4", z4.void()],
  ["Zod 3", z3.void()],
  ["Valibot", v.void()],
  ["ArkType", type("undefined")],
  ["Zod 4, when it is optional,", z4.object({ id: z4.string() }).optional()],
])("a schema of %s that says void takes it too", async (_name, output) => {
  const api = createEmpty(output);
  const { api: faked } = fake(api, { cancel: () => undefined });

  for (const one of [api, faked]) {
    expect(await one.cancel()).toEqual({ status: "ok", data: undefined });
  }
});

test("whoever needs data hears that there was null", async () => {
  const api = createEmpty(z4.object({ id: z4.string() }));

  await expect(api.cancel()).rejects.toThrow("received null");
});
