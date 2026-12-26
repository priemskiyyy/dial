import { bearer, call, dial, pages } from "@priemskiyyy/dial";
import type { DialOptions } from "@priemskiyyy/dial";
import { z } from "zod";

const Print = z.object({ id: z.string() });

/** A small printer, at whatever address a test needs. */
export const openPrints = (options: Partial<Omit<DialOptions, "calls">> = {}) =>
  dial({
    url: "https://api.prints.test/v1",
    auth: bearer("secret"),
    sleep: async () => {},
    ...options,
    calls: {
      prints: {
        get: call("GET /prints/:print", {
          output: Print,
          errors: { 404: "not found" },
        }),
        order: call("POST /prints", {
          input: z.object({ text: z.string() }),
          output: Print,
          errors: {
            402: {
              name: "no money",
              data: z.object({ missing: z.number() }),
            },
          },
          key: "required",
        }),
        upload: call("POST /prints/:print/pictures", {
          output: z.null(),
          headers: z.object({ location: z.string() }),
        }),
        list: pages(
          call("GET /prints", {
            output: z.object({
              prints: z.array(Print),
              next: z.string().nullable(),
            }),
          }),
          ({ next }) => next,
        ),
      },
      ping: call("GET /ping", { output: z.null() }),
    },
  });
