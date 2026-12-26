import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { packages, workspace } from "./packages.mjs";

// Refuses a release that nobody could install, or that nobody wrote down. RELEASING.md has the steps.
//
//   pnpm verify:release           every package, as part of `pnpm check`
//   RELEASE_TAG=dial-v0.1.0 ...   the one of this tag, just before it is published

const { RELEASE_TAG, RELEASE_PRERELEASE, GITHUB_OUTPUT } = process.env;
const core = packages.find(({ directory }) => directory === "packages/core");

const refuse = (problem) => {
  console.error(problem);
  process.exit(1);
};

const { name: coreName, version } = core.manifest;
const [major, minor] = version.split(".");
// All of them are released together. So a fix in one of them may need the core of the same day, and a prerelease is in no other range.
const range = `>=${version} <${major}.${Number(minor) + 1}`;

if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) {
  refuse(`${version} is no version.`);
}

for (const { manifest } of packages) {
  if (manifest.version !== version) {
    refuse(
      `All packages share one version. ${manifest.name} has ${manifest.version}, and the core has ${version}.`,
    );
  }

  if (
    manifest.name !== coreName &&
    manifest.peerDependencies[coreName] !== range
  ) {
    refuse(`${manifest.name} has to ask for ${coreName} ${range}.`);
  }
}

const changelog = readFileSync(path.join(workspace, "CHANGELOG.md"), "utf8");

const readDate = ({ manifest: { name } }) => {
  const begin = `## ${name} ${version} - `;
  const line = changelog.split("\n").find((one) => one.startsWith(begin));

  return (
    line?.slice(begin.length) ??
    refuse(`CHANGELOG.md has no "${begin}..." for this version.`)
  );
};

const dates = new Map(packages.map((one) => [one, readDate(one)]));

if (RELEASE_TAG === undefined) {
  console.log(`${packages.length} packages could be released as ${version}.`);
  process.exit(0);
}

const createTag = ({ manifest: { name } }) =>
  `${name.split("/").at(-1)}-v${version}`;

const released = packages.find((one) => createTag(one) === RELEASE_TAG);

if (released === undefined) {
  refuse(
    `${RELEASE_TAG} is no tag of ours. These are: ${packages.map(createTag).join(", ")}.`,
  );
}

if (!/^\d{4}-\d{2}-\d{2}$/.test(dates.get(released))) {
  refuse(`CHANGELOG.md says "${dates.get(released)}" where the date belongs.`);
}

if (RELEASE_PRERELEASE !== `${version.includes("-")}`) {
  refuse(`On GitHub, ${version} has the wrong mark for a prerelease.`);
}

const { name } = released.manifest;

if (GITHUB_OUTPUT !== undefined) {
  appendFileSync(GITHUB_OUTPUT, `package=${name}\n`);
}

console.log(`${name} ${version} can be released.`);
