import { Effect } from "effect";
import type { RuntimeCaller } from "src/types/internal/RuntimeCaller";
import { joinSignals } from "src/utils/internal/joinSignals";

/** One call as an effect. Whoever interrupts the fiber stops the request, also between two tries. */
export const createEffect =
  (ask: RuntimeCaller): ((...given: Parameters<RuntimeCaller>) => object) =>
  (input, { signal: own, ...options } = {}) =>
    Effect.promise(async (fiber) => {
      const { signal, leave } = joinSignals(
        [fiber, own].filter((one) => one !== undefined),
      );

      try {
        return await ask(input, { ...options, signal });
      } finally {
        leave();
      }
    }).pipe(
      // Giving up is no mistake of anybody, and what the call throws is one.
      Effect.catchDefect((defect) => {
        if (own?.aborted === true && defect === own.reason) {
          return Effect.interrupt;
        }

        return Effect.die(defect);
      }),
      Effect.flatMap(({ status, ...rest }) => {
        if (status !== "ok") {
          return Effect.fail({ _tag: status, ...rest });
        }

        // Data alone would lose what the call was asked to read.
        if ("headers" in rest) {
          return Effect.succeed(rest);
        }

        return Effect.succeed(rest.data);
      }),
    );
