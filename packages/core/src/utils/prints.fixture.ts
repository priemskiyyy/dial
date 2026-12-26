import { bearer, call, dial, pages } from "src/index";
import { z } from "zod";

const Print = z.object({
  id: z.string(),
  state: z.enum(["PRINTING", "SENT"]),
  price: z.object({ amount: z.number(), currency: z.string() }),
});

/** The company that prints our quotes on postcards. The same one as in the README. */
export const prints = dial({
  url: "https://api.prints.test/v1",
  auth: bearer("secret"),
  limit: { times: 100, per: "1m" },
  timeout: "10s",
  calls: {
    prints: {
      get: call("GET /prints/:print", {
        output: Print,
        errors: { 404: "not found" },
      }),
      list: pages(
        call("GET /prints", {
          input: z.object({ state: z.enum(["PRINTING", "SENT"]).optional() }),
          output: z.object({
            prints: z.array(Print),
            next: z.string().nullable(),
          }),
        }),
        ({ next }) => next,
      ),
      order: call("POST /prints", {
        input: z.object({
          quote: z.object({ text: z.string() }),
          address: z.object({ street: z.string(), city: z.string() }),
        }),
        output: Print,
        errors: { 402: "no money", 422: "wrong address" },
        key: "required",
      }),
    },
  },
});
