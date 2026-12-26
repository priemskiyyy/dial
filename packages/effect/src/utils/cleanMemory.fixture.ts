import { setTimeout as sleep } from "node:timers/promises";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

/** Lets go of everything that nobody holds any more. */
export const cleanMemory = async () => {
  setFlagsFromString("--expose-gc");
  // What just ended is still held by the round of the event loop in which it did.
  await sleep(20);
  runInNewContext("gc()");
};
