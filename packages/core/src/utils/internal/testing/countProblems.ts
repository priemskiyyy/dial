import type { Problem } from "src/types/internal/Problem";
import type { StressReport } from "src/types/testing/StressReport";

/** Behind every run, for what was in none. */
const NOWHERE = Number.MAX_SAFE_INTEGER;

/** Equal ones together, with the lowest run that had it, and in the order of these, as the runs arrive in any order. A run has each of them once, as the company may say it first and your code may throw it again. */
export const countProblems = (
  problems: Problem[],
): StressReport["problems"] => {
  const told = new Set<string>();
  const counted = new Map<string, { times: number; lowest: number }>();

  for (const { message, run } of problems) {
    const place = `${run} ${message}`;

    if (run !== undefined && told.has(place)) {
      continue;
    }

    told.add(place);

    const { times, lowest } = counted.get(message) ?? {
      times: 0,
      lowest: NOWHERE,
    };

    counted.set(message, {
      times: times + 1,
      lowest: Math.min(lowest, run ?? NOWHERE),
    });
  }

  return [...counted]
    .sort(([, a], [, b]) => a.lowest - b.lowest)
    .map(([message, { times, lowest }]) => ({
      message,
      times,
      ...(lowest !== NOWHERE && { run: lowest }),
    }));
};
