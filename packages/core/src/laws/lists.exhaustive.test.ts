import { call, dial, DialError, pages } from "src/index";
import type { Dial } from "src/index";
import { attack } from "src/testing";
import { expect, test } from "vitest";
import { z } from "zod";

const PAGES = 3;

const calls = {
  list: pages(
    call("GET /things", {
      output: z.object({ n: z.number(), next: z.string().nullable() }),
      errors: { 404: "not found" },
    }),
    ({ next }) => next,
  ),
};

const url = "https://x.test";

const createPage = (n: number) => ({
  n,
  next: n < PAGES ? `?page=${n + 1}` : null,
});

/** Which pages somebody got, and how it ended. */
const readAll = async ({ list }: Pick<Dial<typeof calls>, "list">) => {
  const got: number[] = [];

  try {
    for await (const { n } of list.all()) {
      got.push(n);
    }
  } catch (error) {
    if (error instanceof DialError) {
      return `${got.join()}: ${error.message}`;
    }

    throw error;
  }

  return `${got.join()}: over`;
};

/** What a line can bring back for a page. Without a status it was cut. */
const MOVES = [200, 404, 408, 429, 500, null];

/** Lets the real client read the list while everything happens that can, and tells how each of these ended. */
const playAll = async (tries: number) => {
  const endings = new Set<string>();

  const walk = async (picked: number[]) => {
    const left = [...picked];
    /** What was asked for when nobody had picked what happens. */
    const open: string[] = [];

    const api = dial({
      url,
      calls,
      tries,
      sleep: async () => {},
      fetch: async (address) => {
        const next = left.shift();
        const status = next === undefined ? null : MOVES[next];

        if (next === undefined) {
          open.push(address);
        }

        if (typeof status !== "number") {
          throw new TypeError("fetch failed");
        }

        const page = new URL(address).searchParams.get("page") ?? "1";

        return Response.json(createPage(Number.parseInt(page, 10)), { status });
      },
    });

    const ending = await readAll(api);

    if (open.length === 0) {
      endings.add(ending);

      return;
    }

    for (const next of MOVES.keys()) {
      await walk([...picked, next]);
    }
  };

  await walk([]);

  return endings;
};

test.each([1, 2])(
  "attack tells every ending of a list with %d tries, and no other",
  async (tries) => {
    const told = new Set<string>();

    await attack(dial({ url, calls, tries }), {
      answers: () => ({
        list: (_input, { page }) =>
          createPage(Number.parseInt(page?.split("=")[1] ?? "1", 10)),
      }),
      act: readAll,
      check: ({ result }) => {
        told.add(result);
      },
    });

    // Each page can be missing or away for one of four reasons, and once all goes well.
    expect(told.size).toBe(PAGES * 5 + 1);
    expect(told).toEqual(await playAll(tries));
  },
);
