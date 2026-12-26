import { stress } from "@priemskiyyy/dial/testing";
import { spawnSync } from "node:child_process";
import { writeSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { prints } from "./prints";

// Writes past the stream, as pino does, and lets a child write there. Then it ends stdout. The report still has to come.
export default stress(prints, {
  answers: () => ({ order: ({ quote }) => ({ id: quote }) }),
  times: 1,
  act: async (api, run) => {
    const { stdout, stderr } = process;

    writeSync(stdout.fd, "by its number\n");
    spawnSync("echo", ["a child"], { stdio: ["ignore", stdout, stderr] });

    await pipeline(Readable.from(["x".repeat(100_000), "\n"]), process.stdout);
    console.log("and goes on talking");

    return api.order({ quote: "Hi" }, { key: `job-${run}` });
  },
});
