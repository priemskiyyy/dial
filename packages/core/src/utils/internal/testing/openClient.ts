import type { ApiPart } from "src/types/internal/ApiPart";
import type { Books } from "src/types/internal/Books";
import type { Chances } from "src/types/internal/Chances";
import type { PreparedCall } from "src/types/internal/PreparedCall";
import type { Reply } from "src/types/internal/Reply";
import type { Connect } from "src/types/testing/Connect";
import type { Stress } from "src/types/testing/Stress";
import { CALL_HEADER } from "src/utils/constants/CALL_HEADER";
import { KEY_HEADER } from "src/utils/constants/KEY_HEADER";
import { createSender } from "src/utils/internal/createSender";
import { getMessage } from "src/utils/internal/getMessage";
import { onAbort } from "src/utils/internal/onAbort";
import type { createWorld } from "src/utils/internal/testing/createWorld";
import { openCompany } from "src/utils/internal/testing/openCompany";

type Options = Pick<Stress, "client"> & {
  world: ReturnType<typeof createWorld>;
  chances: Chances;
  seed: string;
  connect: Connect;
  books: Books;
};

const nameReply = (reply: Reply) => {
  if (reply.type === "data") {
    return "ok";
  }

  if ("because" in reply.answer) {
    return reply.answer.because;
  }

  return reply.answer.status;
};

/** Opens a company, and lets the real client talk to it instead of to the real one. */
export const openClient = async (
  definition: ApiPart["definition"],
  { client, connect, books, ...others }: Options,
) => {
  const { url: _url, calls: _calls, ...own } = definition;
  const { keyHeader = KEY_HEADER } = own;

  const company = openCompany({ ...others, keyHeader, books });

  // Whatever carries it, every request goes to this company. Nothing reaches the real one.
  const line = await connect(company.respond);

  const bring = createSender({
    ...own,
    ...client,
    keyHeader,
    fetch: async (marked, request) => {
      const address = new URL(marked);
      const headers = new Headers(request.headers);

      headers.set(CALL_HEADER, address.hash.slice(1));
      address.hash = "";

      return line.fetch(address.href, { ...request, headers });
    },
  });

  const made = new Map<string, number>();

  return async (run: number, prepared: PreparedCall) => {
    const { name, signal } = prepared;
    const place = `${run}:${encodeURIComponent(name)}`;
    const nth = (made.get(place) ?? 0) + 1;

    made.set(place, nth);

    // The trouble of a call depends on this. So a key that is made by chance, or a time in the body, does not change it.
    const mark = `${place}:${nth}`;
    const over = new AbortController();
    const leave = onAbort(signal, () => over.abort(signal?.reason));
    const begun = performance.now();

    const hear = (what: { answer: string; isLost: boolean }) => {
      const took = performance.now() - begun;

      books.heard.push({ name, took, ...what });
    };

    // What the test itself got wrong is no line that was cut. Nobody should try that again.
    const giveUp = (error: unknown) => {
      books.problems.push({ message: getMessage(error), run });
      over.abort(error);
    };

    company.expect(mark, { prepared, giveUp });

    try {
      // An address never has a hash of its own, and this one goes no further than to `fetch` above.
      const address = `${prepared.address}#${mark}`;

      const reply = await bring({
        ...prepared,
        address,
        signal: over.signal,
      });

      hear({
        answer: nameReply(reply),
        isLost:
          reply.type === "other" &&
          "because" in reply.answer &&
          company.isDone(prepared),
      });

      return reply;
    } catch (error) {
      hear({ answer: "(thrown)", isLost: false });

      throw error;
    } finally {
      leave();
    }
  };
};
