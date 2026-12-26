import type { IncomingMessage } from "node:http";
import { text } from "node:stream/consumers";
import type { Connect } from "@priemskiyyy/dial/testing";
import { listen } from "src/utils/listen";

// Which request this is, so that both ends of the line know it.
const LINE_HEADER = "x-dial-line";

const readRequest = async (incoming: IncomingMessage) => {
  const { method = "", url = "", headersDistinct } = incoming;
  const headers = new Headers();

  for (const [name, values = []] of Object.entries(headersDistinct)) {
    for (const value of values) {
      headers.append(name, value);
    }
  }

  const body = await text(incoming);

  return new Request(new URL(url, "http://127.0.0.1"), {
    method,
    headers,
    body: body === "" ? null : body,
  });
};

/** Puts the company behind a real server on this machine, and sends every request there. */
export const connectOverSocket: Connect = async (respond) => {
  const heard = new Set<string | undefined>();

  let count = 0;
  let trouble: unknown;

  const { url, close } = await listen(async (incoming, outgoing) => {
    heard.add(incoming.headersDistinct[LINE_HEADER]?.[0]);

    const response = await respond(await readRequest(incoming));

    outgoing
      .writeHead(response.status, Object.fromEntries(response.headers))
      .end(await response.text());
  });

  return {
    fetch: async (address, request) => {
      const { pathname, search } = new URL(address);
      const headers = new Headers(request.headers);

      count += 1;

      const line = `${count}`;

      headers.set(LINE_HEADER, line);

      try {
        // Whatever the address says, nothing leaves this machine.
        return await fetch(`${url}${pathname}${search}`, {
          ...request,
          headers,
        });
      } catch (error) {
        // The company cuts a line only after it heard something. And whoever was too slow has given up.
        if (request.signal?.aborted !== true && !heard.has(line)) {
          trouble = error;
        }

        throw error;
      }
    },
    close: async () => {
      await close();

      if (trouble !== undefined) {
        throw new Error(
          "This machine could not carry a request, so the report would blame the company for it. Run fewer at once, or let this process open more files.",
          { cause: trouble },
        );
      }
    },
  };
};
