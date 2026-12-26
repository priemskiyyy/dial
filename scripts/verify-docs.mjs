import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { packages, workspace } from "./packages.mjs";

// VitePress fails on a link to a page that is not there. It says nothing about a heading that is not there, a file beside the pages, or a README. So this follows every link of the site as it was built, and of the markdown around it.

const output = path.join(workspace, "docs/.vitepress/dist");
const SITE = "https://dial.test";
const BASE = "/dial/";

// A file or a folder of this repository, by its whole address.
const HERE = ["blob", "tree"].map(
  (kind) => `https://github.com/priemskiyyy/dial/${kind}/main/`,
);

const dead = [];
const headings = new Map();
let checked = 0;

const readOnce = (file, read) => {
  if (!headings.has(file)) {
    headings.set(file, new Set(read(readFileSync(file, "utf8"))));
  }

  return headings.get(file);
};

const findIds = (html) =>
  Array.from(html.matchAll(/\sid="([^"]+)"/g), ([, id]) => id);

const withoutFences = (markdown) => markdown.replace(/`{3}[\s\S]*?`{3}/g, "");

// As GitHub names the headings of a file.
const findSlugs = (markdown) =>
  Array.from(withoutFences(markdown).matchAll(/^#{1,6} (.+)$/gm), ([, text]) =>
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replace(/\s/g, "-"),
  );

/** Every way to write a link: in the text, with a title, below it as a reference, and as HTML. */
const findLinks = (markdown) =>
  [
    /\]\(\s*<?([^)>\s]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g,
    /^ {0,3}\[[^\]]+\]:\s+<?([^>\s]+)/gm,
    /\s(?:href|src)=["']([^"']+)["']/g,
  ].flatMap((form) => Array.from(markdown.matchAll(form), ([, link]) => link));

const follow = ({ from, link, file, hash, read }) => {
  checked += 1;

  if (file === undefined || !existsSync(file)) {
    dead.push(`${from}: ${link} leads nowhere`);

    return;
  }

  if (hash !== "" && !readOnce(file, read).has(decodeURIComponent(hash))) {
    dead.push(`${from}: ${link} names no heading`);
  }
};

const pages = readdirSync(output, { recursive: true }).filter((file) =>
  file.endsWith(".html"),
);

for (const page of pages) {
  const html = readFileSync(path.join(output, page), "utf8");
  // As a browser reads it: `/dial/testing`, and `/dial/` for the first one.
  const here = `${SITE}${BASE}${page.replace(/(?:^index)?\.html$/, "")}`;

  for (const [, raw] of html.matchAll(/<a\s[^>]*?href="([^"]*)"/g)) {
    const link = raw.replaceAll("&amp;", "&");
    const { origin, pathname, hash } = new URL(link, here);

    if (origin !== SITE) {
      continue;
    }

    const place = decodeURIComponent(pathname);
    const name = place.startsWith(BASE) ? place.slice(BASE.length) : null;

    const file = [name || "index.html", `${name}.html`]
      .filter(() => name !== null)
      .map((one) => path.join(output, one))
      .find((one) => existsSync(one));

    follow({ from: page, link, file, hash: hash.slice(1), read: findIds });
  }
}

const markdowns = [
  "README.md",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "RELEASING.md",
  "SECURITY.md",
  ...packages.map(({ directory }) => path.join(directory, "README.md")),
  // Many read them on GitHub, where a link needs the `.md` that the site leaves out.
  ...readdirSync(path.join(workspace, "docs"))
    .filter((file) => file.endsWith(".md"))
    .map((file) => path.join("docs", file)),
];

for (const markdown of markdowns) {
  const text = withoutFences(
    readFileSync(path.join(workspace, markdown), "utf8"),
  );

  // npm shows the README of a package far away from the files beside it.
  const isShipped = markdown.startsWith("packages/");

  for (const link of findLinks(text)) {
    const here = HERE.find((one) => link.startsWith(one)) ?? "";
    const isHere = here !== "";

    if (!isHere && /^[a-z]+:/.test(link)) {
      continue;
    }

    if (!isHere && isShipped) {
      dead.push(`${markdown}: ${link} is dead on npm. Write the whole address`);
      continue;
    }

    // The site makes this one, so the pages of the site have it, and GitHub does not.
    if (link === "./llms.txt" && existsSync(path.join(output, link))) {
      continue;
    }

    const [name, hash = ""] = link.slice(here.length).split("#");

    const root = isHere
      ? workspace
      : path.dirname(path.join(workspace, markdown));

    const file =
      name === "" ? path.join(workspace, markdown) : path.join(root, name);

    follow({ from: markdown, link, file, hash, read: findSlugs });
  }
}

if (pages.length === 0 || checked === 0) {
  dead.push("There was no link to follow.");
}

if (dead.length > 0) {
  console.error(dead.join("\n"));
  process.exit(1);
}

console.log(
  `${checked} links of ${pages.length} pages and ${markdowns.length} other files lead somewhere.`,
);
