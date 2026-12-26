import type { DialOptions } from "src/types/DialOptions";

/**
 * Opens a line to the company of a stress. The default stays in memory, and the command `dial-stress` opens a real socket.
 *
 * `respond` is the company. When it rejects, the line was cut. When it stays silent, they are too slow.
 *
 * @example
 * ```ts
 * const connect: Connect = async (respond) => ({
 *   fetch: (address, request) => respond(new Request(address, request)),
 *   close: async () => {},
 * });
 * ```
 */
export type Connect = (
  respond: (request: Request) => Promise<Response>,
) => Promise<{
  /** Brings one request there, and the answer back. */
  fetch: NonNullable<DialOptions["fetch"]>;
  /** Is called once, when nobody asks any more. */
  close: () => Promise<unknown>;
}>;
