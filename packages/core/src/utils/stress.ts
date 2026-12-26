import type { CallTree } from "src/types/CallTree";
import type { OneOrSeveral } from "src/types/internal/OneOrSeveral";
import type { Opened } from "src/types/internal/Opened";
import type { Stress } from "src/types/testing/Stress";
import type { StressPlan } from "src/types/testing/StressPlan";
import { NAME } from "src/utils/constants/NAME";
import { getMessage } from "src/utils/internal/getMessage";
import { connectInMemory } from "src/utils/internal/testing/connectInMemory";
import { countProblems } from "src/utils/internal/testing/countProblems";
import { openLine } from "src/utils/internal/testing/openLine";

/**
 * Runs your code many times at once against a company that is broken, busy, slow, or cuts the line now and then.
 *
 * It uses the real client, with the same limit, timeout and tries. Nothing reaches the real company, and nobody asks for the secret.
 *
 * Several APIs go in as `{ payments, mail }`. Each of them has its own client, and those at one origin are one company with one book of keys.
 *
 * @example
 * ```ts
 * const plan = stress(prints, {
 *   answers: () => ({ order: () => print }),
 *   act: (api, run) => orderPrint(api, { key: `job-${run}` }),
 *   times: 1_000,
 *   atOnce: 50,
 * });
 *
 * const { problems, answers } = await plan.run();
 * ```
 */
export const stress = <T extends CallTree, Result, Described = undefined>(
  api: OneOrSeveral<T, Described>,
  {
    answers,
    act,
    check,
    client,
    troubles,
    ...plan
  }: Stress<NoInfer<T>, Result, Opened<T, Described>>,
): StressPlan<T> => ({
  run: async (changes = {}) => {
    const {
      times = plan.times ?? 100,
      atOnce = plan.atOnce ?? 10,
      seed = plan.seed ?? "dial",
      connect = connectInMemory,
    } = changes;

    for (const count of [times, atOnce]) {
      if (!Number.isInteger(count) || count < 1) {
        throw new Error(`${NAME}: nothing runs ${count} times.`);
      }
    }

    const line = await openLine(api, answers(), {
      client,
      troubles,
      seed,
      connect,
    });

    const { sent, done, problems } = line;
    const results: Awaited<Result>[] = [];
    const begun = performance.now();

    let last = 0;

    const work = async () => {
      while (last < times) {
        last += 1;

        const run = last;

        try {
          results.push(await act(line.open(run), run));
        } catch (error) {
          problems.push({ message: getMessage(error), run });
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(atOnce, times) }, work));

      const took = Math.round(performance.now() - begun);

      try {
        await check?.({ results, sent, done });
      } catch (error) {
        problems.push({ message: getMessage(error) });
      }

      return {
        ...line.measure(),
        problems: countProblems(problems),
        took,
        times,
        atOnce,
        seed,
      };
    } finally {
      await line.close();
    }
  },
});
