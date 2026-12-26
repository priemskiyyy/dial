import type { Fields } from "src/types/internal/Fields";
import type { PreparedCall } from "src/types/internal/PreparedCall";
import type { RuntimeCall } from "src/types/internal/RuntimeCall";
import type { RuntimeTree } from "src/types/internal/RuntimeTree";
import type { Send } from "src/types/internal/Send";
import type { Unavailable } from "src/types/Unavailable";
import { DialError } from "src/utils/DialError";
import { findNextAddress } from "src/utils/internal/findNextAddress";
import { prepareCall } from "src/utils/internal/prepareCall";

type Options = { key?: string; signal?: AbortSignal };

const getReason = (answer: { status: string } | Unavailable) => {
  if (!("because" in answer)) {
    return `${answer.status}.`;
  }

  const { status, because, again } = answer;

  return `${status}, because "${because}". Ask again in ${again.in}.`;
};

/** A group may hold a call that is named `route`. Only in a call it is a text. */
const isCall = (one: RuntimeCall | RuntimeTree): one is RuntimeCall =>
  typeof one["route"] === "string";

const createCaller = (
  { path, call, url }: Pick<PreparedCall, "path" | "call"> & { url: string },
  send: Send,
  keep: (input: Fields) => Fields,
) => {
  const name = path.join(".");
  // An app has more than one company, and each of them has a `list`.
  const title = `${new URL(url).host}: ${name}`;

  const prepare = (input: Fields = {}, { key, signal }: Options = {}) =>
    prepareCall({ path, name, title, call, url, keep, input, key, signal });

  const ask = async (input?: Fields, options?: Options) => {
    const { answer } = await send(await prepare(input, options));

    return answer;
  };

  const { next } = call;

  if (next === undefined) {
    return ask;
  }

  const goThrough = async function* (first: Promise<PreparedCall>) {
    let prepared = await first;
    const seen = new Set<string>();

    for (;;) {
      const reply = await send(prepared);

      if (reply.type !== "data") {
        throw new DialError(
          "unexpected",
          `${title} stopped at page ${seen.size + 1}: ${getReason(reply.answer)}`,
        );
      }

      const { data } = reply.answer;

      // Before somebody gets the page, as they may change it.
      const page = next(data, reply.headers, new URL(prepared.address));

      yield data;

      if (page === null) {
        return;
      }

      seen.add(new URL(prepared.address).href);

      const address = findNextAddress(title, page, prepared.address, seen);

      prepared = { ...prepared, page, address };
    }
  };

  const all = (input?: Fields, options?: Options) => {
    // Now, and not when somebody asks for the first page.
    const first = prepare(input, options);

    first.catch(() => {
      // Whoever never asks for one hears nothing of a wrong input.
    });

    return goThrough(first);
  };

  return Object.assign(ask, { all });
};

/** The same tree, with a function in the place of every call. `keep` makes what others may see of an input later. */
export const createCallers = (
  calls: RuntimeTree,
  url: string,
  send: Send,
  keep = (input: Fields) => input,
  group: string[] = [],
): object =>
  Object.fromEntries(
    Object.entries(calls).map(([key, one]) => {
      const path = [...group, key];

      if (isCall(one)) {
        return [key, createCaller({ path, call: one, url }, send, keep)];
      }

      return [key, createCallers(one, url, send, keep, path)];
    }),
  );
