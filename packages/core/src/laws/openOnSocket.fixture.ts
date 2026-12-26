import type { Duration } from "src/index";
import type { openBooks } from "src/laws/books.fixture";
import { listen } from "src/laws/listen.fixture";
import { says } from "src/laws/says.fixture";

// Long enough that no answer is ever too slow, however busy this machine is.
const TIMEOUT: Duration = "30s";

/** The company on a real socket, on this machine only, and a stranger on another one, to whom its redirects point. */
export const openOnSocket = async ({ hear }: ReturnType<typeof openBooks>) => {
  const strangers: string[] = [];

  const stranger = await listen((request, response) => {
    strangers.push(`${request.method} ${request.url}`);
    response.end("{}");
  });

  const company = await listen((request, response) => {
    request.setEncoding("utf8");

    let text = "";

    request.on("data", (part: string) => {
      text += part;
    });

    request.on("end", () => {
      const key = request.headers["idempotency-key"];

      const act = hear({
        method: request.method ?? "",
        key: typeof key === "string" ? key : null,
        secret: request.headers.authorization ?? null,
        path: request.url ?? "",
        text,
      });

      const said = says[act.says];

      if (said === null) {
        response.destroy();

        return;
      }

      response.writeHead(said.status, {
        ...(act.asks === null ? {} : { "retry-after": `${act.asks}` }),
        ...(act.says === "ask over there" ? { location: stranger.url } : {}),
      });

      response.end(said.body ?? undefined);
    });
  });

  return {
    url: company.url,
    fetch,
    timeout: TIMEOUT,
    strangers,
    close: async () => {
      await company.close();
      await stranger.close();
    },
  };
};
