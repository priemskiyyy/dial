import type { CallTree } from "src/types/CallTree";
import type { ApiPart } from "src/types/internal/ApiPart";
import type { Books } from "src/types/internal/Books";
import type { Line } from "src/types/internal/Line";
import type { OneOrSeveral } from "src/types/internal/OneOrSeveral";
import type { Opened } from "src/types/internal/Opened";
import type { RuntimeTestable } from "src/types/internal/RuntimeTestable";
import type { Connect } from "src/types/testing/Connect";
import type { FakeAnswers } from "src/types/testing/FakeAnswers";
import type { Sent } from "src/types/testing/Sent";
import type { Stress } from "src/types/testing/Stress";
import { countEach } from "src/utils/internal/testing/countEach";
import { createWorlds } from "src/utils/internal/testing/createWorlds";
import { listApis } from "src/utils/internal/testing/listApis";
import { openApis } from "src/utils/internal/testing/openApis";
import { openClient } from "src/utils/internal/testing/openClient";
import { readChances } from "src/utils/internal/testing/readChances";

type Options = Pick<Stress, "client" | "troubles"> & {
  seed: string;
  connect: Connect;
};

type Part = ApiPart & { send: Awaited<ReturnType<typeof openClient>> };

/** The time that this part of the calls did not take longer than. */
const findShare = (sorted: number[], share: number) =>
  Math.round(sorted[Math.ceil(sorted.length * share) - 1] ?? 0);

const measure = ({ sent, done, heard }: Books) => {
  const names = [...new Set(heard.map(({ name }) => name))];

  const answers: { [name: string]: { [answer: string]: number } } =
    Object.fromEntries(
      names.map((name) => {
        const given = heard.filter((one) => one.name === name);

        return [name, countEach(given.map(({ answer }) => answer))];
      }),
    );

  const all = heard.map(({ took }) => took);
  const sorted = [...all].sort((a, b) => a - b);

  return {
    answers,
    calls: heard.length,
    requests: sent.length,
    done: done.length,
    unheard: heard.filter(({ isLost }) => isLost).length,
    waited: {
      half: findShare(sorted, 0.5),
      most: findShare(sorted, 0.95),
      longest: findShare(sorted, 1),
    },
  };
};

/** Opens a company for each API, and gives every run an API to talk to it. */
export function openLine<T extends CallTree, Described = undefined>(
  api: OneOrSeveral<T, Described>,
  answers: FakeAnswers<T>,
  options: Options,
): Promise<Line<T, Opened<T, Described>>>;

export async function openLine(
  api: RuntimeTestable,
  answers: object,
  { troubles, connect, ...options }: Options,
): Promise<
  Omit<Line, "open" | "sent" | "done"> & {
    open: (run: number) => object;
    sent: Sent[];
    done: Sent[];
  }
> {
  const books: Books = { sent: [], done: [], problems: [], heard: [] };
  const chances = readChances(troubles);

  const findWorld = createWorlds(answers, books.done);
  const lines: Awaited<ReturnType<Connect>>[] = [];

  const close = async () =>
    Promise.all(lines.map(async (line) => line.close()));

  const connectNext: Connect = async (respond) => {
    const line = await connect(respond);

    lines.push(line);

    return line;
  };

  const parts: Part[] = [];

  try {
    for (const part of listApis(api)) {
      const { definition } = part;

      // One API under two names has one client, and so one limit.
      const before = parts.find((one) => one.definition === definition);

      const send =
        before?.send ??
        (await openClient(definition, {
          ...options,
          connect: connectNext,
          world: findWorld(definition.url),
          chances,
          books,
        }));

      parts.push({ ...part, send });
    }
  } catch (error) {
    await close();

    throw error;
  }

  const { sent, done, problems } = books;

  return {
    open: (run) =>
      openApis(
        parts,
        ({ send }) =>
          async (prepared) =>
            send(run, prepared),
      ),
    sent,
    done,
    problems,
    measure: () => measure(books),
    close,
  };
}
