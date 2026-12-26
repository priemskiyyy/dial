#!/usr/bin/env node
/* v8 ignore file -- this is the process itself, which no test can import. scripts/verify-packages.mjs runs it as an installed command. */
import { registerHooks, syncBuiltinESMExports } from "node:module";
import { inspect } from "node:util";
import { createIo } from "src/utils/createIo";
import { createResolve } from "src/utils/createResolve";
import { createTalk } from "src/utils/createTalk";
import { runCli } from "src/utils/runCli";

// Only the report goes here.
const { stdout, stderr } = process;

const folder = process.cwd();
const io = createIo(folder, { stdout, stderr });

let isOver = false;

registerHooks({ resolve: createResolve(folder) });

// What the app says would stand in the middle of the report, and may end it. The console writes there as well.
for (const name of ["stdout", "stderr"]) {
  Object.defineProperty(process, name, { value: createTalk(stderr) });
}

// For `import { stdout } from "node:process"`.
syncBuiltinESMExports();

const tellFailed = (error: unknown) => {
  io.failed.push(error);
  io.err(`Something failed, and nobody waited for it:\n\n${inspect(error)}`);
};

// Node would end here, and take the report along.
process.on("uncaughtException", tellFailed);

// An app that listens to these itself would keep them to itself.
process.on("unhandledRejection", tellFailed);

// The app may end the process, or never be done with loading. Nobody should take that for a good end.
process.on("exit", () => {
  if (isOver) {
    return;
  }

  io.err("The process ended before there was a report.");
  process.exitCode = 2;
});

// Whoever reads the output may stop in the middle, as `head` does.
stdout.on("error", () => {});
stderr.on("error", () => {});

const code = await runCli(process.argv.slice(2), io);

// The app may still hold a server or a database open, so nobody waits for that. Only for the output.
await new Promise((resolve) => {
  stdout.write("", resolve);
});
await new Promise((resolve) => {
  stderr.write("", resolve);
});

isOver = true;
// Something may have failed behind the report.
process.exit(Math.max(code, Math.min(io.failed.length, 1)));
