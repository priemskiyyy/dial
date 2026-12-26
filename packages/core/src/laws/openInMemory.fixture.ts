import type { Duration } from "src/index";
import type { openBooks } from "src/laws/books.fixture";
import { says } from "src/laws/says.fixture";
import { vi } from "vitest";

const TIMEOUT: Duration = "10s";

/**
 * The company behind a `fetch` that is none. It can also say nothing, as its silence costs no time at all.
 *
 * The clock stands still, or an answer would be too slow whenever this machine is busy.
 */
export const openInMemory = async ({ hear }: ReturnType<typeof openBooks>) => {
  const strangers: string[] = [];

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  const fetch = async (
    address: string,
    { method = "GET", headers, body, signal, redirect }: RequestInit,
  ) => {
    const given = new Headers(headers);

    const act = hear({
      method,
      key: given.get("idempotency-key"),
      secret: given.get("authorization"),
      path: new URL(address).pathname,
      text: await new Response(body ?? null).text(),
    });

    if (act.says === "nothing, and the line stays open") {
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener("abort", () => {
          reject(new Error("aborted"));
        });

        vi.advanceTimersByTime(10_000);
      });
    }

    const said = says[act.says];

    if (said === null) {
      throw new TypeError("fetch failed");
    }

    if (act.says === "ask over there" && redirect !== "manual") {
      strangers.push("a redirect was followed");
    }

    return new Response(said.body, {
      status: said.status,
      headers: act.asks === null ? {} : { "retry-after": `${act.asks}` },
    });
  };

  return {
    url: "https://company.test",
    fetch,
    timeout: TIMEOUT,
    strangers,
    close: async () => {
      vi.useRealTimers();
    },
  };
};
