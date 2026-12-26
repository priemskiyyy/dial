import { existsSync } from "node:fs";
import path from "node:path";

const { specifiers, directory, fixtures } = JSON.parse(
  process.env.DIAL_SNIPPET,
);

/** The file behind an import of a fence: a package in its build, and `src/` next to the fence or in this folder. Undefined for everything else. */
export const findFile = (specifier) => {
  if (!specifier.startsWith("src/")) {
    return specifiers[specifier];
  }

  return [directory, fixtures]
    .map((root) => path.join(root, `${specifier}.ts`))
    .find((candidate) => existsSync(candidate));
};
