import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";

/** A server on this machine only, on a port that is free. Whoever throws cuts the line. */
export const listen = async (
  react: (request: IncomingMessage, response: ServerResponse) => Promise<void>,
) => {
  // Or it closes a line that waited for five seconds, just when the next request goes out on it.
  const options = { keepAliveTimeout: 0 };

  const server = createServer(options, (request, response) => {
    react(request, response).catch(() => {
      response.destroy();
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();

  if (address === null || typeof address === "string") {
    throw new Error("The server has no port.");
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      server.closeAllConnections();

      await new Promise((resolve) => {
        server.close(resolve);
      });
    },
  };
};
