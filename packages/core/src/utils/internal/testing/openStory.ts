import type { CallTree } from "src/types/CallTree";
import type { ApiPart } from "src/types/internal/ApiPart";
import type { OneOrSeveral } from "src/types/internal/OneOrSeveral";
import type { Opened } from "src/types/internal/Opened";
import type { Planned } from "src/types/internal/Planned";
import type { PreparedCall } from "src/types/internal/PreparedCall";
import type { Reply } from "src/types/internal/Reply";
import type { RuntimeTestable } from "src/types/internal/RuntimeTestable";
import type { Samples } from "src/types/internal/Samples";
import type { Send } from "src/types/internal/Send";
import type { Story } from "src/types/internal/Story";
import type { Trouble } from "src/types/internal/Trouble";
import type { FakeAnswers } from "src/types/testing/FakeAnswers";
import type { Sent } from "src/types/testing/Sent";
import type { Unavailable } from "src/types/Unavailable";
import { isGood } from "src/utils/internal/isGood";
import { isRepeatable } from "src/utils/internal/isRepeatable";
import { createWorlds } from "src/utils/internal/testing/createWorlds";
import { listApis } from "src/utils/internal/testing/listApis";
import { listTroubles } from "src/utils/internal/testing/listTroubles";
import { openApis } from "src/utils/internal/testing/openApis";
import { tellName } from "src/utils/internal/testing/tellName";
import { WrongTest } from "src/utils/internal/testing/WrongTest";
import { untilGivenUp } from "src/utils/internal/untilGivenUp";

const MOST_CALLS = 1_000;

const describeCall = ({ name, key }: PreparedCall) => {
  if (key === undefined) {
    return name;
  }

  return `${name} with the key "${key}"`;
};

const WORDS = {
  fails: {
    broken: "they are broken",
    "too busy": "they are too busy",
    "too slow": "they are too slow",
    offline: "the line is cut",
  },
  "is lost": {
    broken: "they break behind the work",
    "too busy": "the answer is lost, and then they are too busy",
    "too slow": "the answer is too slow",
    offline: "the answer is lost",
  },
} satisfies {
  [Type in Exclude<Trouble["type"], "is gone" | "is answered">]: {
    [Because in Unavailable["because"]]: string;
  };
};

const describeTrouble = (trouble: Trouble) => {
  if ("because" in trouble) {
    return `, but ${WORDS[trouble.type][trouble.because]}`;
  }

  if (trouble.type === "is gone") {
    return `, but the answer is lost, and the second try hears "${trouble.name}"`;
  }

  return ` answers "${trouble.name}"`;
};

type Plan<Answers, Beside> = {
  answers: Answers;
  /** What comes with a name that has data. */
  samples: Beside;
  planned: Planned[];
};

/** An API whose company does what it is asked for, but for the trouble that was planned. Or several of them. */
export function openStory<T extends CallTree, Described = undefined>(
  api: OneOrSeveral<T, Described>,
  plan: Plan<FakeAnswers<T>, Samples<T>>,
): Story<T, Opened<T, Described>>;

export function openStory(
  api: RuntimeTestable,
  { answers, samples, planned }: Plan<object, object>,
): Omit<Story, "api" | "sent" | "done"> & {
  api: object;
  sent: Sent[];
  done: Sent[];
} {
  const sent: Sent[] = [];
  const done: Sent[] = [];
  const steps: Trouble[][] = [];
  const lines: string[] = [];

  const over = new AbortController();
  const nothing = new Promise<never>(() => {});
  const stopped = untilGivenUp(nothing, over.signal);

  /** Ends the story here. The code that is told it may catch every error, so nothing comes back to it. */
  const stop = async (error: Error) => {
    over.abort(error);

    return nothing;
  };

  const findWorld = createWorlds(answers, done);

  /** One company, and what it says to each call. */
  const open = ({ definition }: ApiPart): Send => {
    const { isDone, readKey, ask } = findWorld(definition.url);

    const play = async (
      prepared: PreparedCall,
      trouble: Trouble | undefined,
    ): Promise<Reply> => {
      const { signal } = prepared;

      if (trouble === undefined) {
        const { reply } = await untilGivenUp(ask(prepared), signal);

        return reply;
      }

      if (trouble.type === "is lost" || trouble.type === "is gone") {
        await untilGivenUp(ask(prepared), signal);
      }

      if ("because" in trouble) {
        const { because } = trouble;

        return {
          type: "other",
          answer: { status: "unavailable", because, again: { in: "1m" } },
        };
      }

      const tell = async () => tellName(prepared, trouble, samples);

      if (trouble.type === "is answered" && isGood(trouble.status)) {
        const { reply } = await untilGivenUp(ask(prepared, tell), signal);

        return reply;
      }

      if (trouble.type === "is answered") {
        readKey(prepared);
      }

      const { reply } = await tell();

      return reply;
    };

    return async (prepared) => {
      const { name, call, input, key, signal } = prepared;

      signal?.throwIfAborted();

      if (steps.length === MOST_CALLS) {
        return stop(
          new Error(
            `One story has more than ${MOST_CALLS} calls. Who stops it?`,
          ),
        );
      }

      const trouble = planned.find(({ at }) => at === steps.length)?.trouble;

      steps.push(
        listTroubles(call, {
          isDone: isDone(prepared),
          isRepeated: isRepeatable(call) && definition.tries !== 1,
        }),
      );
      sent.push({ call: name, input, key });

      const what = trouble === undefined ? "" : describeTrouble(trouble);

      lines.push(`${describeCall(prepared)}${what}`);

      try {
        return await play(prepared, trouble);
      } catch (error) {
        if (error instanceof WrongTest) {
          return stop(error);
        }

        throw error;
      }
    };
  };

  return {
    api: openApis(listApis(api), open),
    sent,
    done,
    steps,
    lines,
    stopped,
  };
}
