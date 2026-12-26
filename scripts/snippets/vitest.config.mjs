import { fileURLToPath } from "node:url";
import { findFile } from "./resolve.mjs";

// Runs a fence that is a test, as it is written.
export default {
  plugins: [
    {
      name: "dial-snippet",
      enforce: "pre",
      resolveId: (specifier) => findFile(specifier) ?? null,
    },
  ],
  test: {
    include: ["**/*.test.ts"],
    setupFiles: [fileURLToPath(new URL("company.mjs", import.meta.url))],
  },
};
