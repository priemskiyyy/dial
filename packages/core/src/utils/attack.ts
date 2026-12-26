import type { CallTree } from "src/types/CallTree";
import type { OneOrSeveral } from "src/types/internal/OneOrSeveral";
import type { Opened } from "src/types/internal/Opened";
import type { Planned } from "src/types/internal/Planned";
import type { Attack } from "src/types/testing/Attack";
import { NAME } from "src/utils/constants/NAME";
import { getMessage } from "src/utils/internal/getMessage";
import { openStory } from "src/utils/internal/testing/openStory";

const MOST_LINES = 20;

/** The story with its problem first. Of a long one only the end is told, as it went wrong there. */
const formatStory = (problem: string, lines: string[]) => {
  const told = lines.map((line, index) => `  ${index + 1}. ${line}`);
  const left = told.slice(-MOST_LINES);
  const before = told.length - left.length;

  if (before === 0) {
    return [problem, "", ...told].join("\n");
  }

  return [problem, "", `  ${before} calls before`, ...left].join("\n");
};

/**
 * Plays your code again and again, each time with other trouble, the shortest stories first. It throws the first one in which `check` fails.
 *
 * Every call can answer whatever it is described to answer. A write can also be done, and its answer be lost. No reason of an `unavailable` tells which one it was.
 *
 * Code that needs several companies gets all of them: `attack({ payments, mail }, ...)`.
 *
 * @example
 * ```ts
 * await attack(prints, {
 *   answers: () => ({ order: () => print }),
 *   act: (api) => orderPrint(api, { key: "job-1" }),
 *   check: ({ done }) => expect(done.length).toBeLessThan(2),
 * });
 * ```
 */
export const attack = async <T extends CallTree, Result, Described = undefined>(
  api: OneOrSeveral<T, Described>,
  {
    answers,
    act,
    check,
    samples = {},
    troubles = 2,
  }: Attack<NoInfer<T>, Result, Opened<T, Described>>,
) => {
  if (!Number.isInteger(troubles) || troubles < 0) {
    throw new Error(`${NAME}: a story cannot have ${troubles} troubles.`);
  }

  /** Plays one story, and says what could have gone wrong at each of its calls. */
  const tell = async (planned: Planned[]) => {
    const story = openStory(api, { answers: answers(), samples, planned });
    const { sent, done, steps, lines, stopped } = story;

    const play = async () =>
      check({ result: await act(story.api), sent, done });

    try {
      await Promise.race([play(), stopped]);
    } catch (error) {
      throw new Error(formatStory(getMessage(error), lines), { cause: error });
    }

    return steps;
  };

  /** Tells one story, and says which ones have one trouble more. */
  const findLonger = async (planned: Planned[]) => {
    const steps = await tell(planned);
    const from = (planned.at(-1)?.at ?? -1) + 1;

    return steps
      .slice(from)
      .flatMap((can, index) =>
        can.map((trouble) => [...planned, { at: from + index, trouble }]),
      );
  };

  let stories = 0;
  let level: Planned[][] = [[]];

  // One level has one trouble more than the one before, so the shortest story that goes wrong is told first.
  for (let count = 0; count <= troubles; count += 1) {
    const longer: Planned[][] = [];

    for (const planned of level) {
      longer.push(...(await findLonger(planned)));
      stories += 1;
    }

    level = longer;
  }

  return { stories };
};
