import { createServer } from "node:http";
import type { RequestListener } from "node:http";

/** A server on this machine only, on a port that is free. */
export const listen = async (listener: RequestListener) => {
  const server = createServer(listener);

  await new Promise<void>((resolve) => {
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
