import type { RuntimeCaller } from "src/types/internal/RuntimeCaller";
import type { RuntimeCallers } from "src/types/internal/RuntimeCallers";
import { createEffect } from "src/utils/internal/createEffect";

const isCaller = (one: RuntimeCaller | RuntimeCallers): one is RuntimeCaller =>
  typeof one === "function";

/** The same groups, with an effect in the place of every call. */
export const createEffects = (callers: RuntimeCallers): object =>
  Object.fromEntries(
    Object.entries(callers).map(([name, one]) => {
      if (isCaller(one)) {
        return [name, createEffect(one)];
      }

      return [name, createEffects(one)];
    }),
  );
