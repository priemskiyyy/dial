import { call, dial } from "src/index";
import { z } from "zod";

const output = z.object({ id: z.string() });

/** Two companies that one order needs, each with habits of its own. */
export const payments = dial({
  url: "https://pay.test/v1",
  auth: () => {
    throw new Error("No test asks for a secret.");
  },
  limit: { times: 1_000, per: "1s" },
  calls: {
    charge: call("POST /charges", {
      input: z.object({ cents: z.number() }),
      output,
      errors: { 402: "declined" },
      key: "required",
    }),
  },
});

export const mail = dial({
  url: "https://mail.test",
  keyHeader: "x-request-id",
  tries: 1,
  calls: {
    letters: {
      send: call("POST /letters", {
        input: z.object({ to: z.string() }),
        output,
        key: "required",
      }),
    },
  },
});
