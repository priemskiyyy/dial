import { execFile, spawn } from "node:child_process";
import { copyFile } from "node:fs/promises";
import path from "node:path";
import { text } from "node:stream/consumers";
import { promisify } from "node:util";
import { build } from "tsdown";
import { workspace } from "./packages.mjs";
import { openCompany } from "./runtimes/company.mjs";

// Keeps the promises of Dial on this Node, and on every other runtime that is installed. Each one has a `fetch` of its own, and some send a request again without being asked.

const execute = promisify(execFile);
const runtimes = path.join(workspace, "scripts/runtimes");
const bundles = path.join(workspace, ".artifacts/worker");

/** How many ask the Worker at the same time. */
const VISITORS = 30;

const runFile = async (command, args, places) => {
  const { stdout } = await execute(
    command,
    [...args, path.join(runtimes, "main.mjs"), JSON.stringify(places)],
    {
      cwd: workspace,
      timeout: 60_000,
      // Or Deno asks its maker for a newer one, and tests need no network.
      env: { ...process.env, DENO_NO_UPDATE_CHECK: "1" },
    },
  );

  return stdout;
};

/** The one that Cloudflare runs. A request keeps nothing alive for another one there, so it has visitors as well. */
const runWorker = async (command, _args, places) => {
  await build({
    config: false,
    entry: { worker: path.join(runtimes, "worker.mjs") },
    outDir: bundles,
    platform: "neutral",
    dts: false,
    logLevel: "error",
    deps: { alwaysBundle: [/.*/], neverBundle: [/^node:/] },
    outExtensions: () => ({ js: ".mjs" }),
  });

  const config = path.join(bundles, "worker.capnp");

  await copyFile(path.join(runtimes, "worker.capnp"), config);

  const child = spawn(command, ["serve", config, "--control-fd=3"], {
    stdio: ["ignore", "ignore", "pipe", "pipe"],
    timeout: 60_000,
  });

  const complaints = text(child.stderr);

  try {
    const port = await new Promise((resolve, reject) => {
      child.stdio[3].once("data", (line) => resolve(JSON.parse(line).port));
      child.once("error", reject);
      child.once("close", () => reject(new Error("It did not start.")));
    });

    const visit = async (page) => {
      const url = new URL(page, `http://127.0.0.1:${port}`);

      url.searchParams.set("places", JSON.stringify(places));

      const response = await fetch(url);

      return response.text();
    };

    const kept = await visit("/promises");

    for (const [page, expected] of [
      ["/shared", "ok"],
      ["/limited", "ok ok ok"],
    ]) {
      const answers = await Promise.all(
        Array.from({ length: VISITORS }, () => visit(page)),
      );

      const wrong = answers.find((answer) => answer !== expected);

      if (wrong !== undefined) {
        return `${page} said ${wrong}`;
      }
    }

    return kept;
  } catch (error) {
    child.kill();
    error.stderr = await complaints;

    throw error;
  } finally {
    child.kill();
  }
};

const RUNTIMES = [
  { name: "Node", command: process.execPath, args: [], run: runFile },
  { name: "Bun", command: "bun", args: [], run: runFile },
  { name: "Deno", command: "deno", args: ["run", "--allow-all"], run: runFile },
  { name: "Workers", command: "workerd", args: [], run: runWorker },
];

const verify = async ({ name, command, args, run }) => {
  let version;

  try {
    const { stdout } = await execute(command, ["--version"]);

    [version] = /\d+(?:[.-]\d+)+/.exec(stdout) ?? [];
  } catch (error) {
    if (error.code === "ENOENT") {
      return { isBroken: false, text: `${name} is not installed` };
    }

    throw error;
  }

  const company = await openCompany();

  try {
    const said = await run(command, args, company.places);
    const [, kept] = /^(\d+) promises$/m.exec(said) ?? [];

    // Whatever ended well without that line did not look at anything.
    if (kept === undefined) {
      return { isBroken: true, text: `${name} ${version}\n${said}` };
    }

    return { isBroken: false, text: `${name} ${version} kept ${kept}` };
  } catch (error) {
    return {
      isBroken: true,
      text: [`${name} ${version}`, error.message, error.stderr].join("\n"),
    };
  } finally {
    company.close();
  }
};

const answers = await Promise.all(RUNTIMES.map(verify));

if (answers.some(({ isBroken }) => isBroken)) {
  console.error(answers.map(({ text: said }) => said).join("\n"));
  process.exit(1);
}

console.log(`Promises: ${answers.map(({ text: said }) => said).join(", ")}.`);
