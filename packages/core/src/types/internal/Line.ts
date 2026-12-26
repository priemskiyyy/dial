import type { CallTree } from "src/types/CallTree";
import type { Problem } from "src/types/internal/Problem";
import type { Sent } from "src/types/testing/Sent";
import type { StressReport } from "src/types/testing/StressReport";

/** The real client and a company, while a stress goes on between them. */
export type Line<T extends CallTree = CallTree, Api = unknown> = {
  /** What one run talks to, so that the company can tell two runs that ask the same apart. */
  open: (run: number) => Api;
  /** What reached the company. */
  sent: Sent<T>[];
  /** What the company really did. */
  done: Sent<T>[];
  /** What went wrong at the company itself. */
  problems: Problem[];
  measure: () => Pick<
    StressReport<T>,
    "answers" | "calls" | "requests" | "done" | "unheard" | "waited"
  >;
  close: () => Promise<unknown>;
};
