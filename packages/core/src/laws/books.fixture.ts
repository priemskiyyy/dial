import type { Act } from "src/laws/history.fixture";

export type Heard = {
  method: string;
  key: string | null;
  /** What stands in `Authorization`. */
  secret: string | null;
};

type Request = Heard & { path: string; text: string };

const ALL_WELL: Act = { says: "all is well", isDone: true, asks: null };

/**
 * What the company writes down, and what it decides to say: one act for each request, in the order of the script.
 *
 * Its `orders` cost money. It honours a key as such a company does: what was done for a key is not done for it again.
 */
export const openBooks = (script: Act[]) => {
  const acts = [...script];
  const heard: Heard[] = [];
  const orders: string[] = [];

  const hear = ({ method, key, secret, path, text }: Request) => {
    heard.push({ method, key, secret });

    const act = acts.shift() ?? ALL_WELL;
    const order = key === null ? `${path} ${text}` : `${path} for ${key}`;
    const isKnown = key !== null && orders.includes(order);

    if (method === "POST" && act.isDone && !isKnown) {
      orders.push(order);
    }

    return act;
  };

  return { heard, orders, hear };
};
