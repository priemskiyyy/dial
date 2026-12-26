import { bearer, call, dial } from "@priemskiyyy/dial";
import { z } from "zod";

export const prints = dial({
  // One company that says nothing costs all of it, and nobody here looks at that.
  timeout: "1s",
  url: "https://api.prints.test/v1",
  auth: bearer("secret"),
  calls: {
    order: call("POST /prints", {
      input: z.object({ quote: z.string() }),
      output: z.object({ id: z.string() }),
      errors: { 402: "no money" },
      key: "required",
    }),
  },
});
