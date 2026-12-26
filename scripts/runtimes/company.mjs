import { createServer } from "node:http";
import { text } from "node:stream/consumers";

// The company that the promises are kept with. It always runs on Node, whatever runtime asks it.

const listen = async (react) => {
  const server = createServer(react);

  await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
};

/** What the company says to the request that comes at this place. The last one goes for all that come after. */
const createScript = (stranger) => ({
  "/ok": [(_, response) => response.end('{"n":5}')],
  "/none": [(_, response) => response.writeHead(404).end()],
  "/poor": [(_, response) => response.writeHead(402).end('{"n":7}')],
  "/upload": [
    (_, response) =>
      response.writeHead(201, { Location: "/upload/1", "X-Parts": "3" }).end(),
  ],
  "/wrong-secret": [(_, response) => response.writeHead(401).end()],
  "/for-people": [(_, response) => response.end("<html>")],
  "/teapot": [(_, response) => response.writeHead(418).end("short and stout")],
  "/nothing": [(_, response) => response.writeHead(204).end()],
  "/broken": [(_, response) => response.writeHead(500).end()],
  "/other-server": [(_, response) => response.writeHead(421).end()],
  "/silent": [() => {}],
  "/cut": [(request) => request.socket.destroy()],
  "/cut-once": [
    (request) => request.socket.destroy(),
    (_, response) => response.end('{"n":5}'),
  ],
  "/cut-in-the-middle": [
    (_, response) => {
      response.writeHead(200, { "content-length": "100" });
      response.write('{"n":');
      setTimeout(() => response.destroy(), 20);
    },
  ],
  "/busy-once": [
    (_, response) => response.writeHead(429, { "retry-after": "1" }).end(),
    (_, response) => response.end('{"n":5}'),
  ],
  "/busy-for-long": [
    (_, response) => response.writeHead(429, { "retry-after": "3600" }).end(),
  ],
  "/moved": [
    (_, response) =>
      response.writeHead(302, { location: `${stranger}/thief` }).end(),
  ],
  "/list": [
    (_, response) => response.end('{"n":1,"next":"/list?page=2"}'),
    (_, response) => response.end('{"n":2,"next":null}'),
  ],
  "/list-of-a-thief": [
    (_, response) => response.end(`{"n":1,"next":"${stranger}/thief"}`),
  ],
});

/** Opens the company, a stranger who should hear nothing, and a notebook that says what the two heard. `DELETE` empties it. */
export const openCompany = async () => {
  let heard = [];
  let strangers = [];

  const stranger = await listen((request, response) => {
    strangers.push(request.headers);
    response.end("{}");
  });

  const script = createScript(stranger.url);

  const company = await listen(async (request, response) => {
    const { method, url, headers } = request;
    const [path] = url.split("?", 1);
    const body = await text(request);
    const before = heard.filter((one) => one.path === path).length;
    const acts = script[path];

    heard.push({
      method,
      path,
      body,
      key: headers["idempotency-key"],
      secret: headers.authorization,
    });

    (acts[before] ?? acts.at(-1))(request, response);
  });

  const notebook = await listen((request, response) => {
    response.end(JSON.stringify({ heard, strangers }));

    if (request.method === "DELETE") {
      heard = [];
      strangers = [];
    }
  });

  return {
    places: { company: company.url, notebook: notebook.url },
    close: () => {
      company.close();
      stranger.close();
      notebook.close();
    },
  };
};
