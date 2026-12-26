import type { Dial, Unavailable } from "src/index";
import { call, DialError } from "src/index";
import { z } from "zod";

const output = z.object({ n: z.number() });
const input = z.object({ run: z.string() });

/** One call of every kind that is treated in a way of its own. */
export const calls = {
  read: call("GET /things/:thing", {
    input,
    output,
    errors: { 402: "no money", 404: "not found" },
  }),
  order: call("POST /things/:thing", {
    input,
    output,
    errors: { 402: "no money", 404: "not found" },
  }),
  save: call("PUT /things/:thing", {
    input,
    output,
    errors: { 402: "no money", 404: "not found" },
  }),
  remove: call("DELETE /things/:thing", {
    input,
    output,
    // These two come with data, and the others with a name alone.
    errors: { 402: "no money", 404: { name: "not found", data: output } },
  }),
  removeUnnamed: call("DELETE /things/:thing", {
    input,
    output,
    errors: { 402: "no money" },
  }),
  orderOnce: call("POST /things/:thing", {
    input,
    output,
    errors: { 402: { name: "no money", data: output }, 404: "not found" },
    key: "required",
  }),
  saveOnce: call("PUT /things/:thing", {
    input,
    output,
    errors: { 402: "no money", 404: "not found" },
    key: "required",
  }),
  removeOnce: call("DELETE /things/:thing", {
    input,
    output,
    errors: { 402: "no money", 404: "not found" },
    key: "required",
  }),
};

export type Kind = keyof typeof calls;

const isKind = (name: string): name is Kind => name in calls;

export const kinds = Object.keys(calls).filter(isKind);

type Api = Dial<typeof calls>;
type Heard = { status: string; data?: unknown } | Unavailable;

const asks = {
  read: (api, given) => api.read(given),
  order: (api, given) => api.order(given),
  save: (api, given) => api.save(given),
  remove: (api, given) => api.remove(given),
  removeUnnamed: (api, given) => api.removeUnnamed(given),
  orderOnce: (api, given) => api.orderOnce(given, { key: given.run }),
  saveOnce: (api, given) => api.saveOnce(given, { key: given.run }),
  removeOnce: (api, given) => api.removeOnce(given, { key: given.run }),
} satisfies {
  [Name in Kind]: (
    api: Api,
    given: { thing: string; run: string },
  ) => Promise<Heard>;
};

const describe = (heard: Heard) => {
  if ("because" in heard) {
    return `${heard.status}, ${heard.because}`;
  }

  if (heard.status !== "ok" && "data" in heard) {
    return `${heard.status} ${JSON.stringify(heard.data)}`;
  }

  return heard.status;
};

type Asked = {
  api: Api;
  kind: Kind;
  run: string;
  /** Hears of every call before it is made. */
  begin?: () => void;
};

/** Asks as a job does: once more when it is unavailable, with the same key. Gives back everything that it heard. */
export const askTwice = async ({ api, kind, run, begin }: Asked) => {
  const ask = async () => {
    begin?.();

    try {
      return describe(await asks[kind](api, { thing: "a", run }));
    } catch (error) {
      if (error instanceof DialError) {
        return `thrown, ${error.because}`;
      }

      throw error;
    }
  };

  const first = await ask();

  if (!first.startsWith("unavailable")) {
    return [first];
  }

  return [first, await ask()];
};
