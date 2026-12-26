import type { PreparedTry } from "src/types/internal/PreparedTry";
import type { RuntimeCall } from "src/types/internal/RuntimeCall";
import type { Verdict } from "src/types/internal/Verdict";
import { isGood } from "src/utils/internal/isGood";
import { readNamed } from "src/utils/internal/readNamed";

/** What a status means for a try. A name that you gave comes first, whatever the status would mean without it. */
export const judgeStatus = (
  status: number,
  {
    call,
    canBeDone,
  }: Pick<PreparedTry, "canBeDone"> & {
    call: Pick<RuntimeCall, "errors" | "key">;
  },
): Verdict => {
  const named = call.errors[status];

  if (named !== undefined) {
    return { type: "named", ...readNamed(named) };
  }

  if (isGood(status)) {
    return { type: "good" };
  }

  if (status >= 300 && status < 400) {
    return { type: "redirect" };
  }

  if (status === 401 || status === 403) {
    return { type: "refused" };
  }

  // Behind an earlier try with the same key, a conflict is most likely the one with ourselves.
  const isAtWork = status === 409 && canBeDone && call.key !== undefined;

  if (status === 408 || isAtWork) {
    return { type: "unavailable", because: "too slow" };
  }

  if (status === 429) {
    return { type: "unavailable", because: "too busy" };
  }

  if (status >= 500) {
    return { type: "unavailable", because: "broken" };
  }

  return { type: "unexpected" };
};
