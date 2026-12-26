import { inspect } from "node:util";
import type { Io } from "src/types/Io";
import type { Order } from "src/types/Order";
import { connectOverSocket } from "src/utils/connectOverSocket";
import { countFailed } from "src/utils/countFailed";
import { findPlan } from "src/utils/findPlan";
import { formatReport } from "src/utils/formatReport";
import { getMessage } from "src/utils/getMessage";
import { readOrder } from "src/utils/readOrder";
import { watchSilence } from "src/utils/watchSilence";

const USAGE = `Usage: dial-stress <file> [--times <n>] [--at-once <n>] [--seed <text>] [--json]

Runs your code many times at once against a company on this machine, which is
broken, busy, slow, or cuts the line now and then. Nothing reaches a real one.

  <file>      a module that exports a stress(...) by default
  --times     how often your code runs
  --at-once   how many of them at the same time
  --seed      the same seed brings the same trouble
  --json      prints the report as JSON

Exits with 0 when no problem was found, with 1 when there was one, and with 2
when it could not do it.`;

const load = async (file: string, io: Io) => {
  try {
    return await io.load(file);
  } catch (error) {
    throw new Error(`${file} could not be loaded.`, { cause: error });
  }
};

const runOrder = async (order: Order, io: Io) => {
  if (order.type === "help") {
    io.out(USAGE);

    return 0;
  }

  const { file, isJson, changes } = order;
  const plan = findPlan(await load(file, io));

  if (plan === undefined) {
    io.err(`${file} exports no stress by default.`);

    return 2;
  }

  const { problems, ...rest } = await plan.run({
    ...changes,
    connect: watchSilence(connectOverSocket, io.err),
  });

  // Node tells of a promise that nobody waited for only when nothing else is left to do.
  await new Promise((resolve) => {
    setImmediate(resolve);
  });

  const report = {
    ...rest,
    problems: [...problems, ...countFailed(io.failed)],
  };

  io.out(isJson ? JSON.stringify(report, null, 2) : formatReport(report));

  return Math.min(report.problems.length, 1);
};

/** With the place where it happened, as a file may import a hundred others. */
const describe = (error: unknown) => {
  if (error instanceof Error && error.cause !== undefined) {
    return `${error.message}\n\n${inspect(error.cause)}`;
  }

  return inspect(error);
};

/** Does what somebody typed behind `dial-stress`, and gives back the code to exit with. */
export const runCli = async (given: string[], io: Io) => {
  let order: Order;

  try {
    order = readOrder(given);
  } catch (error) {
    io.err(`${getMessage(error)}\n\n${USAGE}`);

    return 2;
  }

  try {
    return await runOrder(order, io);
  } catch (error) {
    io.err(describe(error));

    return 2;
  }
};
