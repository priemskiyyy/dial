import { stress } from "@priemskiyyy/dial/testing";
import { once } from "node:events";
import { Readable } from "node:stream";
import { prints } from "./prints";

const LARGE = ["x".repeat(100_000), "\n"];

// Says more at once than a pipe can hold, and goes on when that is gone.
export default stress(prints, {
  answers: () => ({ order: ({ quote }) => ({ id: quote }) }),
  times: 3,
  act: async (api, run) => {
    const large = Readable.from(LARGE);

    large.pipe(process.stdout, { end: false });
    await once(large, "end");

    return api.order({ quote: "Hi" }, { key: `job-${run}` });
  },
});
