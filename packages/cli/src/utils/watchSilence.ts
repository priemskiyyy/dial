import type { Connect } from "@priemskiyyy/dial/testing";

const PATIENCE = 10_000;

const NOTICE =
  "Nothing was asked for 10 seconds, and there is no report yet. A run may wait for the limit of this API, or for something in your code that may never come, such as a lock that nobody gives back. This goes on, and Ctrl+C ends it.";

/** The same line, but it tells when nobody asks for a while. A run that waits forever would otherwise look like one that is slow. */
export const watchSilence = (
  connect: Connect,
  tell: (text: string) => void,
): Connect => {
  let asking = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => clearTimeout(timer);

  const listen = () => {
    stop();

    if (asking === 0) {
      timer = setTimeout(() => tell(NOTICE), PATIENCE);
    }
  };

  return async (respond) => {
    const line = await connect(respond);

    listen();

    return {
      fetch: async (address, request) => {
        asking += 1;
        listen();

        try {
          return await line.fetch(address, request);
        } finally {
          asking -= 1;
          listen();
        }
      },
      close: async () => {
        stop();
        await line.close();
      },
    };
  };
};
