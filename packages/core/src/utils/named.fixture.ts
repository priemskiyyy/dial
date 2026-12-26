import { call, dial } from "src/index";
import type { DialOptions } from "src/index";
import { z } from "zod";

/** How much is missing. On the wire it stands in cents, as a text. */
const Missing = z.object({
  missing: z.string().transform((cents) => Number.parseInt(cents, 10) / 100),
});

const calls = {
  order: call("POST /orders", {
    output: z.object({ id: z.string() }),
    errors: {
      402: { name: "no money", data: Missing },
      409: "taken",
    },
    key: "required",
  }),
  remove: call("DELETE /orders/:order", {
    output: z.null(),
    errors: {
      404: { name: "gone", data: z.object({ since: z.string() }) },
      // Two statuses with one name, and each has its own shape.
      410: { name: "gone", data: z.object({ by: z.string() }) },
      423: "gone",
    },
  }),
};

/** A shop that says more than a name when it refuses something. */
export const openShop = (options: Partial<DialOptions> = {}) =>
  dial({
    url: "https://shop.test",
    sleep: async () => {},
    ...options,
    calls,
  });
