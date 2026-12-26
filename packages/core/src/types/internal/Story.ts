import type { CallTree } from "src/types/CallTree";
import type { Trouble } from "src/types/internal/Trouble";
import type { Sent } from "src/types/testing/Sent";

/** One story of `attack()`, while somebody tells it. */
export type Story<T extends CallTree = CallTree, Api = unknown> = {
  /** What to tell it with. */
  api: Api;
  sent: Sent<T>[];
  done: Sent<T>[];
  /** What could go wrong at each call, from the first one. */
  steps: Trouble[][];
  /** The story so far, one line for each call. */
  lines: string[];
  /** Is rejected when somebody asks forever. */
  stopped: Promise<never>;
};
