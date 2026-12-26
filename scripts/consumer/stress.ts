import assert from "node:assert/strict";
import { stress } from "@priemskiyyy/dial/testing";
import { prints } from "./prints.js";

// scripts/verify-packages.mjs runs it with the installed command: dial-stress stress.ts
export default stress(prints, {
  answers: () => ({ order: ({ quote }) => ({ id: quote }) }),
  troubles: { broken: 0.3, offline: 0.3, "too busy": 0, "too slow": 0 },
  act: async (api, run) => {
    for (;;) {
      const { status } = await api.order(
        { quote: `quote ${run}` },
        { key: `job-${run}` },
      );

      if (status !== "unavailable") {
        return status;
      }
    }
  },
  check: ({ results, done }) => {
    assert.equal(done.length, results.length);
  },
});
