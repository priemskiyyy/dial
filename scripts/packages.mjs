import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const workspace = fileURLToPath(new URL("..", import.meta.url));

// Every published package, with its workspace-relative directory and manifest.
export const packages = readdirSync(path.join(workspace, "packages")).map(
  (name) => {
    const directory = path.join("packages", name);

    return {
      directory,
      manifest: JSON.parse(
        readFileSync(path.join(workspace, directory, "package.json"), "utf8"),
      ),
    };
  },
);
