import assert from "node:assert/strict";
import path from "node:path";
import ts from "typescript";
import { workspace } from "./packages.mjs";

// A large API must not make the editor slow. Every call may cost the compiler a few steps more, and never more for the hundredth than for the first.
//
// It counts what TypeScript instantiates and not the seconds, so every machine gets the same number.

// Raise it on purpose, not by accident.
const MOST_FOR_EACH_CALL = 1_000;

const file = path.join(workspace, "scale.virtual.ts");
const dist = path.join(workspace, "packages/core/dist");

const options = {
  strict: true,
  noEmit: true,
  exactOptionalPropertyTypes: true,
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  types: ["node"],
  paths: {
    "@priemskiyyy/dial": [path.join(dist, "index.d.ts")],
    "@priemskiyyy/dial/testing": [path.join(dist, "testing.d.ts")],
  },
};

// Ten calls as real ones are: named errors, keys, forms, pages, and names in the path.
const writeGroup = (group) => `
  group${group}: {
    get: call("GET /v${group}/accounts/:account/things/:thing", { output: Thing, errors: { 404: "not found", 409: "taken ${group}" } }),
    find: call("GET /v${group}/things", { input: z.object({ state: z.enum(["a", "b"]).optional() }), output: z.array(Thing) }),
    list: pages(call("GET /v${group}/pages", { input: z.object({ ids: z.array(z.string()).optional() }), output: Page }), ({ next }) => next),
    walk: pages(call("GET /v${group}/accounts/:account/pages", { output: Page }), ({ next }) => next),
    add: call("POST /v${group}/things", { input: Order, output: Thing, errors: { 402: "no money" }, key: "required" }),
    say: call("POST /v${group}/things/:thing/words", { input: Order, output: Thing }),
    form: call("POST /v${group}/things/:thing/do:it", { body: "form", input: z.object({ "metadata[a]": z.string() }), output: Thing }),
    put: call("PUT /v${group}/things/:thing", { input: Order, output: Thing, errors: { 404: "not found" } }),
    change: call("PATCH /v${group}/things/:thing", { input: Order, output: Thing, key: "required" }),
    remove: call("DELETE /v${group}/things/:thing", { output: z.null(), errors: { 404: "not found" } }),
  },`;

// Each group is asked and handled once, as an app does.
const writeUse = (group) => `
export const use${group} = async () =>
  match(await api.group${group}.get({ account: "1", thing: "2" }))
    .with({ status: "ok" }, ({ data }) => data.id)
    .with({ status: P.union("not found", "taken ${group}") }, () => "")
    .with({ status: "unavailable" }, ({ again }) => again.in)
    .exhaustive();`;

const writeApp = (groups) => `
import { call, dial, pages } from "@priemskiyyy/dial";
import { fake } from "@priemskiyyy/dial/testing";
import { match, P } from "ts-pattern";
import { z } from "zod";

const Thing = z.object({ id: z.string(), at: z.string() });
const Order = z.object({ name: z.string(), size: z.number().optional(), tags: z.array(z.string()) });
const Page = z.object({ things: z.array(Thing), next: z.string().nullable() });

export const api = dial({ url: "https://x.test", calls: {${groups.map(writeGroup).join("")}
} });
${groups.map(writeUse).join("")}

export const faked = fake(api, { group0: { get: () => ({ id: "1", at: "" }) } });
`;

const count = (calls) => {
  const app = writeApp(Array.from({ length: calls / 10 }, (_, group) => group));
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile } = host;

  host.fileExists = (name) => name === file || fileExists(name);

  host.getSourceFile = (name, ...rest) => {
    if (name !== file) {
      return getSourceFile(name, ...rest);
    }

    return ts.createSourceFile(name, app, ...rest);
  };

  const program = ts.createProgram([file], options, host);
  const problems = ts.getPreEmitDiagnostics(program);

  assert.equal(
    problems.length,
    0,
    ts.formatDiagnostics(problems.slice(0, 3), {
      getCanonicalFileName: (name) => name,
      getCurrentDirectory: () => workspace,
      getNewLine: () => "\n",
    }),
  );

  return program.getInstantiationCount();
};

const [few, some, many] = [10, 110, 410].map(count);
const early = Math.round((some - few) / 100);
const late = Math.round((many - some) / 300);

assert(
  late <= MOST_FOR_EACH_CALL,
  `Every call more costs ${late} steps, not ${MOST_FOR_EACH_CALL}.`,
);

// The names of the groups get longer, and nothing else may differ.
assert(
  late <= early + 5,
  `Every call costs ${early} steps in a small API, and ${late} in a large one. So something looks at all of them for each one.`,
);

console.log(
  `410 calls type-check, and every call more costs TypeScript ${late} steps, as many as in a small API (${early}).`,
);
