import { stress } from "@priemskiyyy/dial/testing";
import legacy from "./legacy.cjs";
import { prints } from "./prints";

// As a pool of connections, which nobody closes.
setInterval(() => {}, 1_000);

// Many apps only write it down, and go on.
process.on("unhandledRejection", () => {});

// scripts/verify-packages.mjs runs it with the installed command, on what an app does and a test does not.
export default stress(prints, {
  answers: () => ({ order: ({ quote }) => ({ id: quote }) }),
  times: 3,
  act: async (api, run) => {
    console.log(`${legacy.name} talks`);
    process.stdout.write("so does a logger\n");

    if (run === 1) {
      Promise.reject(new Error("nobody awaits"));
    }

    return api.order({ quote: "Hi" }, { key: `job-${run}` });
  },
});
