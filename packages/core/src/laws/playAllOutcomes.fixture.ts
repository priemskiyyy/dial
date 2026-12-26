import { dial } from "src/index";
import type { Kind } from "src/laws/outcomes.fixture";
import { askTwice, calls } from "src/laws/outcomes.fixture";

/** What a company does with one request: whether it works, and what the line brings back. */
type Move = { works: boolean; status: number | null };

/** How far one life has come. */
type Life = {
  requests: number;
  isDone: boolean;
  /** Whether the call that goes on now is the one that did it. */
  isSameCall: boolean;
  /** How many moves there were to pick from when the picked ones ran out. */
  open: number | null;
};

const LINES = [null, 408, 500];

/**
 * Everything that a sensible company can do now. It is written after what companies do, and shares nothing with the one of `attack`.
 *
 * It does a thing for a key once, and says the same again. It does not refuse what it did a moment ago for the same call. What was removed may be gone.
 */
const listMoves = (kind: Kind, { isDone, isSameCall }: Life): Move[] => {
  const { route, errors, key } = calls[kind];
  const canWork = !route.startsWith("GET ");
  const canRefuse = !isDone || (key === undefined && !isSameCall);
  const isGone = isDone && key === undefined && route.startsWith("DELETE ");

  return [
    { works: canWork, status: 200 },
    { works: false, status: 429 },
    ...LINES.map((status) => ({ works: false, status })),
    ...(canWork ? LINES.map((status) => ({ works: true, status })) : []),
    ...(isGone ? [{ works: false, status: 404 }] : []),
    ...(canRefuse
      ? Object.keys(errors).map((status) => ({
          works: false,
          status: Number.parseInt(status, 10),
        }))
      : []),
  ];
};

/** Lets the real client live through everything that can happen to `kind`, and tells how each of these lives ended. */
export const playAllOutcomes = async (kind: Kind, tries: number) => {
  const outcomes = new Set<string>();

  /** Plays the moves that were picked, and says how many there were to pick from when they ran out. */
  const play = async (picked: number[]) => {
    const life: Life = {
      requests: 0,
      isDone: false,
      isSameCall: false,
      open: null,
    };

    const api = dial({
      url: "https://x.test",
      calls,
      tries,
      sleep: async () => {},
      fetch: async () => {
        const moves = listMoves(kind, life);
        const move = moves[picked[life.requests] ?? -1];

        life.requests += 1;

        if (move === undefined) {
          life.open = life.open ?? moves.length;
          throw new Error("Nobody picked what happens now.");
        }

        if (move.works) {
          life.isDone = true;
          life.isSameCall = true;
        }

        if (move.status === null) {
          throw new TypeError("fetch failed");
        }

        return Response.json({ n: 1 }, { status: move.status });
      },
    });

    const heard = await askTwice({
      api,
      kind,
      run: "1",
      begin: () => {
        life.isSameCall = false;
      },
    });

    if (life.open === null) {
      outcomes.add([...heard, life.isDone ? "done" : "not done"].join(" / "));
    }

    return life.open;
  };

  const walk = async (picked: number[]) => {
    const open = await play(picked);

    for (let next = 0; next < (open ?? 0); next += 1) {
      await walk([...picked, next]);
    }
  };

  await walk([]);

  return outcomes;
};
