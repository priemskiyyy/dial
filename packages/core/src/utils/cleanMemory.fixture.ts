import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { sleepOnTimer } from "src/utils/internal/sleepOnTimer";

/** Lets go of everything that nobody holds any more. */
export const cleanMemory = async () => {
  setFlagsFromString("--expose-gc");
  // What just ended is still held by the round of the event loop in which it did.
  await sleepOnTimer(20);
  runInNewContext("gc()");
};
