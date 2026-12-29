import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "tsdown";
import ts from "typescript";
import { packages, workspace } from "./packages.mjs";

// Builds and packs every package as it would be published, installs the tarballs into an empty app, and uses them there.

// What RELEASING.md publishes. It is what was installed here, and not built again.
const release = path.join(workspace, ".artifacts/release");
const consumer = mkdtempSync(path.join(tmpdir(), "dial-consumer-"));

// Somebody reads this number before they install anything. Raise it on purpose, not by accident.
const LARGEST = 5_400;

const run = (command, args, cwd = consumer) => {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    });
  } catch (error) {
    throw new Error(
      `${command} ${args.join(" ")} failed:\n${error.stdout}\n${error.stderr}`,
      { cause: error },
    );
  }
};

const FORBIDDEN = [ts.SyntaxKind.AnyKeyword, ts.SyntaxKind.ReadonlyKeyword];

const verifyDeclaration = (file) => {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
  );

  const visit = (node) => {
    // `-readonly` takes one away.
    if (ts.isMappedTypeNode(node)) {
      assert(
        node.readonlyToken === undefined ||
          node.readonlyToken.kind === ts.SyntaxKind.MinusToken,
        `${file} adds readonly`,
      );
    }

    assert(
      !FORBIDDEN.includes(node.kind),
      `${file} exposes ${ts.SyntaxKind[node.kind]}`,
    );
    ts.forEachChild(node, visit);
  };

  visit(source);
};

try {
  rmSync(release, { recursive: true, force: true });
  run("pnpm", ["build"], workspace);

  const tarballs = packages.map(({ directory, manifest }) => {
    const root = path.join(workspace, directory);

    run("pnpm", ["exec", "publint", "--strict", directory], workspace);

    const folder = path.join(release, manifest.name);

    mkdirSync(folder, { recursive: true });

    const [packed] = JSON.parse(
      run(
        "npm",
        ["pack", "--ignore-scripts", "--json", "--pack-destination", folder],
        root,
      ),
    );

    const files = packed.files.map((file) => file.path);

    const entries =
      manifest.exports === undefined
        ? Object.values(manifest.bin)
        : ["dist/index.js", "dist/index.d.ts"];

    // The core promises a skill for agents.
    const skill =
      manifest.name === "@priemskiyyy/dial" ? ["agent/SKILL.md"] : [];

    // Whoever ships a copy of Noon ships its license, too.
    const bundled =
      manifest.devDependencies?.["@priemskiyyy/noon"] === undefined
        ? []
        : ["dist/noon/LICENSE"];

    for (const required of [
      "README.md",
      "LICENSE",
      ...bundled,
      ...skill,
      ...entries,
    ]) {
      assert(
        files.includes(path.normalize(required)),
        `${manifest.name} ships no ${required}`,
      );
    }

    assert.deepEqual(
      files.filter((file) =>
        /^src\/|\.(?:test|fixture|contracts)\./.test(file),
      ),
      [],
      `${manifest.name} ships files that nobody needs`,
    );

    for (const field of ["dependencies", "optionalDependencies"]) {
      assert.equal(manifest[field], undefined, `${manifest.name} has ${field}`);
    }

    assert(
      manifest.scripts?.["lint:typescript"] !== undefined,
      `${manifest.name} has no lint:typescript, so nobody checks its types`,
    );

    for (const file of readdirSync(path.join(root, "dist"), {
      recursive: true,
    })) {
      const source = path.join(root, "dist", file);

      if (!/\.(?:js|d\.ts)$/.test(file)) {
        continue;
      }

      const text = readFileSync(source, "utf8");

      assert(!/from\s+["']src\//.test(text), `${file} kept the src alias`);

      // ESLint reads the sources. This is what somebody really installs, with everything that a build may add.
      if (manifest.name === "@priemskiyyy/dial") {
        assert(
          !/(?:from|import)\s*\(?["'][^."']/.test(text),
          `${file} needs something that is not in the core`,
        );
      }

      if (file.endsWith(".d.ts")) {
        verifyDeclaration(source);
      }
    }

    const tarball = path.join(folder, packed.filename);
    const sum = createHash("sha256").update(readFileSync(tarball));

    writeFileSync(
      path.join(folder, "SHA256SUMS"),
      `${sum.digest("hex")}  ${packed.filename}\n`,
    );

    return tarball;
  });

  writeFileSync(
    path.join(consumer, "package.json"),
    JSON.stringify({
      name: "consumer",
      private: true,
      type: "module",
      scripts: { stress: "dial-stress stress.ts" },
    }),
  );

  // What an app brings along itself. From this workspace, so that nothing is downloaded.
  const neighbours = ["zod", "effect", "@types/node"].map((name) =>
    realpathSync(path.join(workspace, "node_modules", name)),
  );

  run("npm", [
    "install",
    "--offline",
    "--no-audit",
    "--no-fund",
    ...tarballs,
    ...neighbours,
  ]);

  for (const file of [
    "app.ts",
    "ending.ts",
    "hard.ts",
    "legacy.cjs",
    "legacy-part.cjs",
    "leaving.ts",
    "library.ts",
    "loading.ts",
    "lost.ts",
    "piping.ts",
    "prints.ts",
    "stress.ts",
  ]) {
    copyFileSync(
      path.join(workspace, "scripts/consumer", file),
      path.join(consumer, file),
    );
  }

  // The installed command as a script, as the docs have it, on files that nobody has compiled.
  const script = ["run", "--silent", "stress", "--", "--times", "20", "--json"];
  const report = JSON.parse(run("npm", script));

  assert.deepEqual(report.problems, []);
  assert.deepEqual([report.times, report.done], [20, 20]);
  assert(report.requests > 20, "the company never had any trouble");

  // An app holds old packages and open connections, forgets a promise, and talks.
  const spawnStress = (file) => {
    const { signal, status, stdout, stderr } = spawnSync(
      "node_modules/.bin/dial-stress",
      [file, "--json"],
      { cwd: consumer, encoding: "utf8", timeout: 20_000 },
    );

    assert.equal(signal, null, `${file} never ends`);

    return { status, stdout, stderr };
  };

  const lost = spawnStress("lost.ts");

  assert.equal(lost.status, 1, lost.stderr);
  assert.deepEqual(JSON.parse(lost.stdout).problems, [
    { message: "Nobody waited for it: lost in the last run", times: 1 },
  ]);

  const hard = spawnStress("hard.ts");

  assert.equal(hard.status, 1, hard.stderr);
  assert.deepEqual(JSON.parse(hard.stdout).problems, [
    { message: "Nobody waited for it: nobody awaits", times: 1 },
  ]);
  assert.match(hard.stderr, /legacy talks/);
  assert.match(hard.stderr, /so does a logger/);
  assert.match(hard.stderr, /nobody waited for it:\s+Error: nobody awaits/);

  // Through a shell, as Node gives its children sockets, and only a real pipe makes them wait. Whoever reads what the app says may stop in the middle, as `head` does.
  for (const file of ["piping.ts", "ending.ts"]) {
    for (const reader of ["cat", "head -c 100"]) {
      const { signal } = spawnSync(
        "sh",
        [
          "-c",
          `node_modules/.bin/dial-stress ${file} --json 2>&1 >piped.json | ${reader}`,
        ],
        { cwd: consumer, encoding: "utf8", timeout: 20_000 },
      );

      const piped = readFileSync(path.join(consumer, "piped.json"), "utf8");

      assert.equal(signal, null, `${file} into ${reader} never ends`);
      assert.deepEqual(JSON.parse(piped).problems, []);
    }
  }

  // Whoever reads it may stop in the middle, as `2>&1 | head` does.
  const unread = spawn("node_modules/.bin/dial-stress", ["hard.ts"], {
    cwd: consumer,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 20_000,
    killSignal: "SIGKILL",
  });

  unread.stdout.destroy();
  unread.stderr.destroy();

  const [, killedBy] = await once(unread, "exit");

  assert.equal(killedBy, null, "without a reader it never ends");

  // Whoever ends it before there is a report gets no good end.
  for (const file of ["leaving.ts", "loading.ts"]) {
    const { status, stdout, stderr } = spawnStress(file);

    assert.deepEqual([status, stdout], [2, ""], `${file}: ${stderr}`);
    assert.match(stderr, /ended before there was a report/);
  }

  // A server has the types of Node, and many projects have those of the browser too.
  for (const lib of [["es2022"], ["es2022", "dom", "dom.iterable"]]) {
    writeFileSync(
      path.join(consumer, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          exactOptionalPropertyTypes: true,
          skipLibCheck: false,
          declaration: true,
          target: "es2022",
          module: "nodenext",
          lib,
          types: ["node"],
        },
        files: ["app.ts", "library.ts", "stress.ts"],
      }),
    );

    for (const compiler of [
      "node_modules/.bin/tsc",
      "tools/typescript-7/node_modules/.bin/tsc",
    ]) {
      run(path.join(workspace, compiler), ["-p", "."]);
      assert.equal(
        run("node", ["app.js"]).trim(),
        'ok | not found | /v1/prints | /v1/prints?page=2 | refused | not found | prints.get | 6 stories | no effect | {"prints.get":{"too slow":1}}',
      );
    }
  }

  const { bundles } = await build({
    config: false,
    cwd: path.join(workspace, "packages/core"),
    entry: ["src/index.ts"],
    platform: "neutral",
    minify: true,
    dts: false,
    write: false,
    // Or it empties `dist`.
    clean: false,
    logLevel: "error",
  });

  const size = gzipSync(
    bundles
      .flatMap(({ chunks }) => chunks.map(({ code = "" }) => code))
      .join(""),
  ).byteLength;

  assert(size <= LARGEST, `The core has ${size} bytes, not ${LARGEST}`);

  console.log(
    `${packages.length} packages: packed, installed, type-checked on TypeScript 6 and 7, and run on Node ${process.version}. The core has ${size} bytes, minified and compressed.`,
  );
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
