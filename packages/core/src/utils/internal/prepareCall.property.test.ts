import * as fc from "fast-check";
import { call, DialError } from "src/index";
import { prepareCall } from "src/utils/internal/prepareCall";
import { expect, test } from "vitest";
import { z } from "zod";

const one = call("GET /a/:first/b/:second/c", {
  input: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  output: z.null(),
});

const prepare = (input: { [name: string]: unknown }) =>
  prepareCall({
    path: ["one"],
    name: "one",
    title: "x.test: one",
    call: one,
    url: "https://x.test",
    input,
    key: undefined,
    signal: undefined,
    keep: (given) => given,
  });

// Every character, and those that mean something in a path more often.
const text = fc.oneof(
  fc.string({ unit: "binary" }),
  fc.string({
    unit: fc.constantFrom(".", "/", "\\", "%", "2", "e", "?", "#", ":", " "),
  }),
);

test("whatever an id is, it stays one part of the path or is refused", async () => {
  await fc.assert(
    fc.asyncProperty(text, text, async (first, second) => {
      const prepared = await prepare({ first, second }).catch(
        (error: unknown) => error,
      );

      if (prepared instanceof DialError) {
        expect(prepared.because).toBe("wrong input");

        return;
      }

      expect(prepared).toHaveProperty("address");

      const { address } = await prepare({ first, second });
      const { origin, pathname, search, hash } = new URL(address);
      const parts = pathname.split("/");

      expect([origin, search, hash]).toEqual(["https://x.test", "", ""]);
      expect(parts.map((part) => decodeURIComponent(part))).toEqual([
        "",
        "a",
        first,
        "b",
        second,
        "c",
      ]);
    }),
    {
      // Chance finds these most of the time, and that is not enough.
      examples: [".", "..", "a/../..", "%2e", "?#"].map((id) => [id, id]),
      numRuns: 500,
    },
  );
});

test("what stands in the address is what was asked for", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.dictionary(
        fc.string({ unit: "grapheme" }).filter((name) => {
          return !["first", "second", "__proto__"].includes(name);
        }),
        fc.oneof(fc.string({ unit: "grapheme" }), fc.integer(), fc.boolean()),
        { noNullPrototype: true },
      ),
      async (fields) => {
        const { address } = await prepare({
          ...fields,
          first: "1",
          second: "2",
        });

        expect(Object.fromEntries(new URL(address).searchParams)).toEqual(
          Object.fromEntries(
            Object.entries(fields).map(([name, value]) => [name, `${value}`]),
          ),
        );
      },
    ),
    { numRuns: 300 },
  );
});
