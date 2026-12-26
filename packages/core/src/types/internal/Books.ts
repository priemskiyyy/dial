import type { Problem } from "src/types/internal/Problem";
import type { Sent } from "src/types/testing/Sent";

/** What is written down while a stress goes on, for all of its companies together. */
export type Books = {
  /** What reached a company. */
  sent: Sent[];
  /** What a company really did. */
  done: Sent[];
  /** What went wrong at a company itself. */
  problems: Problem[];
  /** What each call heard, and after how many milliseconds. */
  heard: {
    name: string;
    answer: string;
    took: number;
    /** They did it, and the caller does not know. */
    isLost: boolean;
  }[];
};
