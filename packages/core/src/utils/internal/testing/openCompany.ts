import type { Books } from "src/types/internal/Books";
import type { Chances } from "src/types/internal/Chances";
import type { PreparedCall } from "src/types/internal/PreparedCall";
import type { Told } from "src/types/internal/Told";
import type { Unavailable } from "src/types/Unavailable";
import { CALL_HEADER } from "src/utils/constants/CALL_HEADER";
import { getMessage } from "src/utils/internal/getMessage";
import { parseDuration } from "src/utils/internal/parseDuration";
import type { createWorld } from "src/utils/internal/testing/createWorld";
import { pickTrouble } from "src/utils/internal/testing/pickTrouble";

type Options = {
  world: ReturnType<typeof createWorld>;
  chances: Chances;
  seed: string;
  keyHeader: string;
  books: Books;
};

/** An answer, or the reason why there is none. */
type Said = Response | { because: Unavailable["because"]; seconds: number };

type Fail = (seconds: number) => Response | Promise<Response>;

const readMark = ({ headers }: Request) => `${headers.get(CALL_HEADER)}`;

const failWith = (status: number, seconds: number) => {
  const headers = { "retry-after": `${seconds}` };

  return new Response(null, { status, headers });
};

const fail: { [Because in Unavailable["because"]]: Fail } = {
  broken: (seconds) => failWith(500, seconds),
  "too busy": (seconds) => failWith(429, seconds),
  "too slow": () => new Promise<never>(() => {}),
  offline: () => Promise.reject(new Error("The line was cut.")),
};

const say = ({ reply, raw, init }: Told): Said => {
  if (reply.type === "data") {
    const headers = new Headers(reply.headers);

    // Copied from a real answer, they speak about its bytes and not about these.
    headers.delete("content-length");
    headers.delete("content-encoding");

    return Response.json(raw, { headers });
  }

  const { answer } = reply;

  if ("because" in answer) {
    const { because, again } = answer;

    return { because, seconds: Math.ceil(parseDuration(again.in) / 1_000) };
  }

  // Some statuses may have no body at all.
  const body = "data" in answer && raw !== null ? JSON.stringify(raw) : null;

  return new Response(body, init);
};

/** A call that somebody made, and how to end it when the test itself is wrong about it. */
type Expected = {
  id: string;
  prepared: PreparedCall;
  giveUp: (error: unknown) => void;
};

/** A company that does what it is asked for, but for the trouble that it has. It speaks HTTP, and does not know what carries it. */
export const openCompany = ({
  world: { isDone, ask },
  chances,
  seed,
  keyHeader,
  books,
}: Options) => {
  const expected = new Map<string, Expected>();
  const seen = new Map<string, number>();

  /** Has to come before the request, so that the company knows which call it is. No two calls have the same mark. */
  const expect = (mark: string, { prepared, giveUp }: Omit<Expected, "id">) => {
    const { call, address, key = null, body = "" } = prepared;
    const [method] = call.route.split(" ", 1);
    const { pathname, search } = new URL(address);

    expected.set(mark, {
      id: JSON.stringify([method, `${pathname}${search}`, key, body]),
      prepared,
      giveUp,
    });
  };

  const work = async (request: Request): Promise<Said> => {
    const { method, url, headers } = request;
    const { pathname, search } = new URL(url);
    const path = `${pathname}${search}`;
    const body = await request.text();
    const mark = readMark(request);
    const known = expected.get(mark);
    const id = JSON.stringify([method, path, headers.get(keyHeader), body]);

    if (known?.id !== id) {
      throw new Error(
        `Something came that no call has sent: ${method} ${path}`,
      );
    }

    const { prepared } = known;
    const { name, input, key } = prepared;
    const times = (seen.get(mark) ?? 0) + 1;

    seen.set(mark, times);
    books.sent.push({ call: name, input, key });

    const trouble = await pickTrouble(chances, `${seed} ${mark} ${times}`);

    if (trouble === "broken" || trouble === "too busy") {
      return { because: trouble, seconds: 1 };
    }

    const told = await ask(prepared);

    // They did it, and nobody hears of it.
    if (trouble !== undefined) {
      return { because: trouble, seconds: 1 };
    }

    return say(told);
  };

  return {
    isDone,
    expect,
    respond: async (request: Request) => {
      let said: Said;

      try {
        said = await work(request);
      } catch (error) {
        const known = expected.get(readMark(request));

        if (known === undefined) {
          books.problems.push({ message: getMessage(error) });
        }

        known?.giveUp(error);

        throw error;
      }

      if (said instanceof Response) {
        return said;
      }

      return fail[said.because](said.seconds);
    },
  };
};
