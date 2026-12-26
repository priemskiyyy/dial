import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vitest/config";

const packages = fileURLToPath(new URL("packages", import.meta.url));

const entries: { [specifier: string]: string } = {
  "@priemskiyyy/dial": path.join(packages, "core/src/index.ts"),
  "@priemskiyyy/dial/testing": path.join(packages, "core/src/testing.ts"),
  "@priemskiyyy/dial-effect": path.join(packages, "effect/src/index.ts"),
};

// Tests run on the sources, so that nobody tests a build of yesterday. `src/utils/dial` belongs to the package whose `/src/` folder holds the importer.
const sources: Plugin = {
  name: "dial-package-sources",
  enforce: "pre",
  resolveId(specifier, importer) {
    const entry = entries[specifier];

    if (entry !== undefined) {
      return entry;
    }

    const boundary = importer?.lastIndexOf("/src/") ?? -1;

    if (!specifier.startsWith("src/") || boundary < 0) {
      return null;
    }

    const file = `${importer?.slice(0, boundary)}/${specifier}.ts`;

    if (!existsSync(file)) {
      return null;
    }

    return file;
  },
};

export default defineConfig({
  plugins: [sources],
  test: {
    globals: false,
    allowOnly: false,
    restoreMocks: true,
    // The second one is for `pnpm test:gaps`, which runs in the folder of the core.
    include: ["packages/*/src/**/*.test.ts", "src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.ts"],
      exclude: ["**/*.fixture.ts", "**/*.contracts.ts", "**/types/**"],
      reporter: ["text", "json-summary"],
      thresholds: {
        lines: 100,
        statements: 100,
        functions: 100,
        branches: 100,
      },
    },
  },
});
