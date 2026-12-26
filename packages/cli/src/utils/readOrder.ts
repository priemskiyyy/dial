import { parseArgs } from "node:util";
import type { Order } from "src/types/Order";

// More runs than that is a mistyped number, and nobody waits for the end.
const MOST = 1_000_000;

const readCount = (name: string, text: string | undefined) => {
  if (text === undefined) {
    return undefined;
  }

  const count = Number.parseInt(text, 10);

  if (!/^[1-9]\d*$/.test(text) || count > MOST) {
    throw new Error(
      `--${name} is a whole number from 1 to ${MOST.toLocaleString("en")}, and not "${text}".`,
    );
  }

  return count;
};

/** Reads what somebody typed behind `dial-stress`. It throws when that is no order. */
export const readOrder = (given: string[]): Order => {
  const { values, positionals } = parseArgs({
    args: given,
    allowPositionals: true,
    options: {
      times: { type: "string" },
      "at-once": { type: "string" },
      seed: { type: "string" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    return { type: "help" };
  }

  const [file, ...rest] = positionals;

  if (file === undefined) {
    throw new Error("Which file?");
  }

  if (rest.length > 0) {
    throw new Error("One file at a time.");
  }

  return {
    type: "stress",
    file,
    isJson: values.json,
    changes: {
      times: readCount("times", values.times),
      atOnce: readCount("at-once", values["at-once"]),
      seed: values.seed,
    },
  };
};
