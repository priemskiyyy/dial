// What docs/pages.md says of `.all()`, checked by TanStack Oracles over what a company may write into `next`.
//
// Law: `.all()` goes from page to page as the company says, gives every page once, and ends. The secret goes along to the pages of this company, and to nobody else, in whatever way the address of somebody else is written down.
//
// A company is five pages and what stands in the `next` of each. Both companies are real servers on this machine, as it is the socket that says who heard the secret, and not an address that somebody read.
import { inspect } from "node:util";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import fc from "fast-check";
import { bearer, call, dial, DialError, pages } from "src/index";
import { listen } from "src/laws/listen.fixture";
import { match, P } from "ts-pattern";
import { z } from "zod";

// ---- The histories. Whatever a company can write that is an address, to a page of its own or to somebody else.

type ToPage =
  | "in full"
  | "as a path"
  | "with a place in the page"
  | "with a password of its own";

type ToStranger =
  | "in full"
  | "without a scheme"
  | "with the slashes the other way round"
  | "behind the name of the company";

type Next =
  | { to: "nowhere" }
  | { to: "no address" }
  | { to: "a page"; page: number; written: ToPage }
  | { to: "a stranger"; written: ToStranger };

type History = {
  /** What stands in `next`, page by page. The first page is the one that somebody asks for. */
  links: Next[];
  /** A page that the company cannot find today. */
  broken: number | null;
};

const PAGES = 5;

const next: fc.Arbitrary<Next> = fc.oneof(
  {
    weight: 1,
    arbitrary: fc.record({ to: fc.constant<"nowhere">("nowhere") }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      to: fc.constant<"no address">("no address"),
    }),
  },
  {
    weight: 9,
    arbitrary: fc.record({
      to: fc.constant<"a page">("a page"),
      page: fc.nat(PAGES - 1),
      written: fc.constantFrom<ToPage>(
        "in full",
        "as a path",
        "with a place in the page",
        "with a password of its own",
      ),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      to: fc.constant<"a stranger">("a stranger"),
      written: fc.constantFrom<ToStranger>(
        "in full",
        "without a scheme",
        "with the slashes the other way round",
        "behind the name of the company",
      ),
    }),
  },
);

// ---- The model. It walks over numbers, and has never seen an address.

type End = { end: "over" | "thrown" };

type Step = { at: number } | End;

type Walk = { given: number[] } & End;

const model = ({ links, broken }: History): Walk => {
  const given: number[] = [];
  let step: Step = { at: 0 };

  while ("at" in step) {
    if (step.at === broken) {
      return { given, end: "thrown" };
    }

    given.push(step.at);

    step = match<Next, Step>(links[step.at] ?? { to: "nowhere" })
      .with({ to: "nowhere" }, () => ({ end: "over" }))
      .with({ to: P.union("a stranger", "no address") }, () => ({
        end: "thrown",
      }))
      // The secret of Dial is the only one that goes over this line.
      .with({ to: "a page", written: "with a password of its own" }, () => ({
        end: "thrown",
      }))
      .with({ to: "a page" }, ({ page }) => {
        // It was there already, so it would lead around in a circle.
        if (given.includes(page)) {
          return { end: "thrown" };
        }

        return { at: page };
      })
      .exhaustive();
  }

  return { given, end: step.end };
};

// ---- The driver. `.all()` of a real `dial()`, against two real servers.

const SECRET = "Bearer secret";

/** The first page has two addresses, and links name the one that was asked. */
const createAddress = (page: number) => {
  if (page === 0) {
    return "/pages";
  }

  return `/pages?page=${page}`;
};

type Hosts = { company: string; stranger: string };

const toPage = {
  "in full": ({ company }, address) => `${company}${address}`,
  "as a path": (_hosts, address) => address,
  "with a place in the page": (_hosts, address) => `${address}#here`,
  "with a password of its own": ({ company }, address) =>
    `${company.replace("http://", "http://me:open@")}${address}`,
} satisfies { [Way in ToPage]: (hosts: Hosts, address: string) => string };

const toStranger = {
  "in full": ({ stranger }) => `http://${stranger}/pages`,
  "without a scheme": ({ stranger }) => `//${stranger}/pages`,
  "with the slashes the other way round": ({ stranger }) =>
    `\\\\${stranger}\\pages`,
  "behind the name of the company": ({ company, stranger }) =>
    `${company}@${stranger}/pages`,
} satisfies { [Way in ToStranger]: (hosts: Hosts) => string };

const write = (link: Next, hosts: Hosts) =>
  match(link)
    .with({ to: "nowhere" }, () => null)
    .with({ to: "no address" }, () => "http://")
    .with({ to: "a page" }, ({ page, written }) =>
      toPage[written](hosts, createAddress(page)),
    )
    .with({ to: "a stranger" }, ({ written }) => toStranger[written](hosts))
    .exhaustive();

const Page = z.object({ page: z.number(), next: z.string().nullable() });

type Go = (url: string, give: (page: number) => void) => Promise<void>;

/** Goes through all pages, as somebody who uses Dial does. */
const goWithDial: Go = async (url, give) => {
  const api = dial({
    url,
    auth: bearer("secret"),
    sleep: async () => {},
    calls: {
      list: pages(call("GET /pages", { output: Page }), (one) => one.next),
    },
  });

  for await (const { page } of api.list.all()) {
    give(page);
  }
};

const drive =
  (go: Go) =>
  async (
    { links, broken }: History,
    observe: (checkpoint: string, value: unknown) => void,
  ) => {
    const strangers: unknown[] = [];
    const wrong: unknown[] = [];
    const given: number[] = [];

    const stranger = await listen(({ headers }, response) => {
      strangers.push(headers.authorization ?? "no secret");
      response.end(JSON.stringify({ page: -1, next: null }));
    });

    const company = await listen(({ headers, url = "" }, response) => {
      const page = Number.parseInt(
        new URL(url, "http://company").searchParams.get("page") ?? "0",
        10,
      );

      if (headers.authorization !== SECRET) {
        wrong.push(headers.authorization ?? "no secret");
      }

      const hosts = {
        company: company.url,
        stranger: stranger.url.replace("http://", ""),
      };

      if (page === broken) {
        response.writeHead(500);
      }

      response.end(
        JSON.stringify({
          page,
          next: write(links[page] ?? { to: "nowhere" }, hosts),
        }),
      );
    });

    let end = "over";

    try {
      await go(company.url, (page) => given.push(page));
    } catch (error) {
      end =
        error instanceof DialError && error.because === "unexpected"
          ? "thrown"
          : inspect(error);
    } finally {
      await company.close();
      await stranger.close();
    }

    observe("strangers", strangers);
    observe("pages", given);
    observe("end", end);
    observe("asked without the secret", wrong);
  };

// ---- The check, in the order of what it costs to be wrong.

const LAWS = {
  strangers: "nobody else hears anything",
  pages: "every page once, in the order of the company",
  end: "it ends, and says why when that was too early",
  secret: "the company always hears the secret",
};

const check = (trace: Observation[], { given, end }: Walk) => {
  const [strangers, seen, ended, wrong] = trace.map(({ value }) => value);

  return (
    differs("strangers", LAWS.strangers, strangers, []) ??
    differs("pages", LAWS.pages, seen, given) ??
    differs("end", LAWS.end, ended, end) ??
    differs("asked without the secret", LAWS.secret, wrong, []) ??
    pass
  );
};

const FAR = "ended by itself after three pages or more";
const STRANGER = "was sent to a stranger";
const CIRCLE = "was sent around in a circle";
const BROKEN = "one in the middle was away";
const NO_ADDRESS = "was sent to nothing that is an address";

/** A client as everybody writes it at first: it goes where it is told. It stops after ten pages, or this test would not. */
const goAnywhere: Go = async (url, give) => {
  let address: string | null = `${url}/pages`;

  for (let count = 0; address !== null && count < 10; count += 1) {
    const response = await fetch(address, {
      headers: { authorization: SECRET },
    });

    const page = Page.parse(await response.json());

    give(page.page);

    address = page.next === null ? null : new URL(page.next, address).href;
  }
};

oracleProperty({
  id: "dial.pages",
  law: {
    statement:
      "`.all()` gives every page that the company points to, once and in this order. It throws `unexpected` when a page points to another company, to a page that was there already, to nothing that is an address, or to a page that is away, and nobody but the company ever hears of it.",
    authority:
      "docs/pages.md (What `.all()` refuses) and docs/secrets.md (Where it goes).",
    limits:
      "A stranger has another port here, and not another name. A page that is away stays away.",
  },
  owns: [
    "src/utils/internal/findNextAddress.ts",
    "src/utils/internal/createCallers.ts",
  ],
  histories: {
    arbitrary: fc.record({
      links: fc.array(next, { minLength: 1, maxLength: PAGES }),
      broken: fc.option(fc.nat(PAGES - 1), { freq: 3 }),
    }),
    runs: 150,
    fixedSeeds: [20261224],
    states: [FAR, STRANGER, CIRCLE, BROKEN, NO_ADDRESS],
    constructed: [
      {
        name: "five pages, and then no more",
        enters: [FAR],
        build: (): History => ({
          links: [
            { to: "a page", page: 1, written: "as a path" },
            { to: "a page", page: 2, written: "in full" },
            { to: "a page", page: 3, written: "with a place in the page" },
            { to: "a page", page: 4, written: "as a path" },
            { to: "nowhere" },
          ],
          broken: null,
        }),
      },
      {
        name: "somebody else on the second page",
        enters: [STRANGER],
        build: (): History => ({
          links: [
            { to: "a page", page: 1, written: "as a path" },
            { to: "a stranger", written: "without a scheme" },
          ],
          broken: null,
        }),
      },
      {
        name: "the second page is away",
        enters: [BROKEN],
        build: (): History => ({
          links: [{ to: "a page", page: 1, written: "as a path" }],
          broken: 1,
        }),
      },
      {
        name: "nonsense on the first page",
        enters: [NO_ADDRESS],
        build: (): History => ({ links: [{ to: "no address" }], broken: null }),
      },
      {
        name: "back to the first one",
        enters: [CIRCLE],
        build: (): History => ({
          links: [
            { to: "a page", page: 1, written: "as a path" },
            { to: "a page", page: 0, written: "with a place in the page" },
          ],
          broken: null,
        }),
      },
    ],
  },
  model,
  reached: ({ links, broken }, _trace, { given, end }) => {
    const last = given.at(-1);
    const link = last === undefined ? undefined : links[last];
    const isMissing = broken !== null && !given.includes(broken);

    return [
      { state: FAR, isEntered: end === "over" && given.length > 2 },
      { state: STRANGER, isEntered: link?.to === "a stranger" },
      { state: NO_ADDRESS, isEntered: link?.to === "no address" },
      {
        state: CIRCLE,
        isEntered: link?.to === "a page" && given.includes(link.page),
      },
      {
        state: BROKEN,
        isEntered: isMissing && link?.to === "a page" && link.page === broken,
      },
    ].flatMap(({ state, isEntered }) => {
      if (!isEntered) {
        return [];
      }

      return [state];
    });
  },
  driver: drive(goWithDial),
  check: (_history, trace, expected) => check([...trace], expected),
  calibrations: [
    {
      name: "a client that goes where it is told",
      law: LAWS.strangers,
      history: { constructed: "somebody else on the second page" },
      driver: drive(goAnywhere),
    },
    {
      name: "a client that never notices a circle",
      law: LAWS.pages,
      history: { constructed: "back to the first one" },
      driver: drive(goAnywhere),
    },
  ],
});
