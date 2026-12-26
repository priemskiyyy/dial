import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Io } from "src/types/Io";

/** The two places to write to, and the modules as they are seen from this folder. */
export const createIo = (
  folder: string,
  { stdout, stderr }: Pick<NodeJS.Process, "stdout" | "stderr">,
): Io => ({
  out: (text) => {
    stdout.write(`${text}\n`);
  },
  err: (text) => {
    stderr.write(`${text}\n`);
  },
  failed: [],
  load: async (file) => {
    const loaded: unknown = await import(
      pathToFileURL(path.resolve(folder, file)).href
    );

    return loaded;
  },
});
