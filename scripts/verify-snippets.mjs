import { execFile } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { build } from "tsdown";
import ts from "typescript";
import { packages, workspace } from "./packages.mjs";

// Compiles and runs every `ts` fence of the READMEs, the docs and the skill, so that an example cannot drift from what it shows.
//
// - A file is one application. A fence whose first line is `// src/prints.ts` is that module for the other fences, and what it does not write itself is in `scripts/snippets/src`.
// - `expect-error=TS2322` requires that error. Such a fence is not run.
// - The company behind `api.prints.test` is `scripts/snippets/company.mjs`. Nothing goes over the network.
// - A fence that imports Vitest is a test, and runs as one.

const output = path.join(workspace, ".artifacts", "snippets");
const fixtures = path.join(workspace, "scripts", "snippets");
const built = path.join(workspace, ".artifacts", "built");
const FENCE = /^```ts(?: (.*))?$/;

// A fence that looks like code to a reader, and that nothing would compile.
const UNREAD =
  /^\s*(?:```|~~~)\W*(?:tsx?|[cm]ts|typescript|jsx?|[cm]js|javascript)\b/i;

const execute = promisify(execFile);
const failures = [];
const runnable = [];
let checked = 0;

const listMarkdown = (directory) =>
  readdirSync(path.join(workspace, directory), {
    recursive: true,
    withFileTypes: true,
  }).flatMap(({ name, parentPath }) => {
    if (!name.endsWith(".md") || /node_modules|\.vitepress/.test(parentPath)) {
      return [];
    }

    return [path.relative(workspace, path.join(parentPath, name))];
  });

const readFences = (file) => {
  const fences = [];
  let open = null;

  for (const [index, text] of readFileSync(path.join(workspace, file), "utf8")
    .split("\n")
    .entries()) {
    if (open !== null && text === "```") {
      fences.push(open);
      open = null;
      continue;
    }

    if (open !== null) {
      open.body.push(text);
      continue;
    }

    const [match, properties = ""] = text.match(FENCE) ?? [];

    if (match !== undefined) {
      open = { file, line: index + 1, properties, body: [] };
      continue;
    }

    if (UNREAD.test(text)) {
      failures.push(
        `${file}:${index + 1}: write this fence as \`\`\`ts at the start of the line, or nobody checks it`,
      );
    }
  }

  if (open !== null) {
    failures.push(`${file}:${open.line}: this fence never ends`);
  }

  return fences;
};

// A command has nothing that an example could import.
const libraries = packages.filter(
  ({ manifest }) => manifest.exports !== undefined,
);

for (const { directory, manifest } of libraries) {
  await build({
    config: false,
    cwd: path.join(workspace, directory),
    entry: Object.values(manifest.exports).map(({ import: entry }) =>
      entry.replace("./dist/", "src/").replace(/\.js$/, ".ts"),
    ),
    outDir: path.join(built, manifest.name),
    platform: "neutral",
    target: "es2022",
    dts: true,
    logLevel: "error",
  });
}

rmSync(output, { recursive: true, force: true });

// `@priemskiyyy/dial/testing` is `.artifacts/built/@priemskiyyy/dial/testing.js`.
const specifiers = Object.fromEntries(
  libraries.flatMap(({ manifest }) =>
    Object.entries(manifest.exports).map(([entry, { import: file }]) => [
      path.posix.join(manifest.name, entry),
      path.join(built, manifest.name, path.basename(file)),
    ]),
  ),
);

const { options } = ts.convertCompilerOptionsFromJson(
  {
    target: "ES2022",
    lib: ["ES2022"],
    module: "ESNext",
    moduleResolution: "Bundler",
    strict: true,
    noUncheckedIndexedAccess: true,
    exactOptionalPropertyTypes: true,
    verbatimModuleSyntax: true,
    skipLibCheck: true,
    noEmit: true,
    types: ["node"],
  },
  workspace,
);

const files = [
  "README.md",
  "docs",
  ...packages.map(({ directory }) => directory),
].flatMap((entry) => (entry.endsWith(".md") ? [entry] : listMarkdown(entry)));

for (const file of files) {
  const directory = path.join(output, file.replace(/\W+/g, "_"));
  const fences = readFences(file);
  const paths = new Set();

  for (const fence of fences) {
    const [, name] = fence.body[0]?.match(/^\/\/ (src\/[\w/.-]+)$/) ?? [];
    const isTest = fence.body.some((text) => text.endsWith('from "vitest";'));
    const own = `line${fence.line}${isTest ? ".test" : ""}.ts`;

    fence.path = path.join(directory, name ?? own);

    if (paths.has(fence.path)) {
      failures.push(`${file}:${fence.line}: a second fence is ${name} too`);
    }

    paths.add(fence.path);
    mkdirSync(path.dirname(fence.path), { recursive: true });
    writeFileSync(fence.path, `${fence.body.join("\n")}\nexport {};\n`);
  }

  const program = ts.createProgram({
    rootNames: fences.map((fence) => fence.path),
    options: {
      ...options,
      paths: {
        ...Object.fromEntries(
          Object.entries(specifiers).map(([name, target]) => [
            name,
            [target.replace(/\.js$/, ".d.ts")],
          ]),
        ),
        "src/*": [path.join(directory, "src/*"), path.join(fixtures, "src/*")],
      },
    },
  });

  const diagnostics = ts.getPreEmitDiagnostics(program);

  // What a fence imports from `scripts/snippets` has to be right as well, or it is `any`.
  for (const { file: source, messageText } of diagnostics) {
    if (source === undefined || source.fileName.startsWith(fixtures)) {
      failures.push(
        `${source?.fileName ?? file}: ${ts.flattenDiagnosticMessageText(messageText, "\n")}`,
      );
    }
  }

  for (const fence of fences) {
    const own = diagnostics.filter(
      (diagnostic) => diagnostic.file?.fileName === fence.path,
    );

    const codes = own.map(({ code }) => `TS${code}`);
    const [, expected] = fence.properties.match(/expect-error=(TS\d+)/) ?? [];

    checked += 1;

    if (expected === undefined) {
      runnable.push({ ...fence, directory });
    }

    if (expected !== undefined && codes.join() !== expected) {
      failures.push(
        `${file}:${fence.line}: expected ${expected}, got ${codes.join(", ") || "no error"}`,
      );
    }

    for (const { start, file: source, messageText, code } of own) {
      if (expected === `TS${code}`) {
        continue;
      }

      const { line } = source.getLineAndCharacterOfPosition(start ?? 0);

      failures.push(
        `${file}:${fence.line + line + 1}: TS${code} ${ts.flattenDiagnosticMessageText(messageText, "\n")}`,
      );
    }
  }
}

const vitest = path.join(workspace, "node_modules/vitest/vitest.mjs");
const register = path.join(fixtures, "register.mjs");

const config = path.join(fixtures, "vitest.config.mjs");

const run = async ({ file, line, path: target, directory }) => {
  const args = target.endsWith(".test.ts")
    ? [vitest, "run", "--config", config, "--root", directory, target]
    : ["--disable-warning=ExperimentalWarning", "--import", register, target];

  try {
    await execute(process.execPath, args, {
      cwd: directory,
      timeout: 60_000,
      env: {
        ...process.env,
        PRINTS_SECRET: "secret",
        DIAL_SNIPPET: JSON.stringify({ specifiers, directory, fixtures }),
      },
    });
  } catch (error) {
    failures.push(
      `${file}:${line}: does not run\n${error.stdout}\n${error.stderr}`,
    );
  }
};

if (failures.length === 0) {
  await Promise.all(runnable.map(run));
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

if (!existsSync(output) || checked === 0) {
  console.error("There was no snippet to check.");
  process.exit(1);
}

console.log(
  `${checked} snippets of ${files.length} files compile, ${runnable.length} of them run, and none is skipped.`,
);
