import { stress } from "@priemskiyyy/dial/testing";
import { prints } from "./prints";

// scripts/verify-packages.mjs runs it with the installed command. The last thing that happens is a promise that fails.
export default stress(prints, {
  answers: () => ({ order: ({ quote }) => ({ id: quote }) }),
  times: 1,
  act: async (api) => {
    await api.order({ quote: "Hi" }, { key: "job-1" });

    Promise.reject(new Error("lost in the last run"));
  },
});
