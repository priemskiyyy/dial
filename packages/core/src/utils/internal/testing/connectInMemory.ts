import type { Connect } from "src/types/testing/Connect";

/** A line without a network. */
export const connectInMemory: Connect = (respond) =>
  Promise.resolve({
    fetch: async (address, init) => respond(new Request(address, init)),
    close: () => Promise.resolve(),
  });
