import type { Chances } from "src/types/internal/Chances";
import { isReason } from "src/utils/internal/testing/isReason";

/**
 * Which trouble this request has, or `undefined` when it has none.
 *
 * It depends on the text alone, and not on who came first. So the same requests have the same trouble again, in whatever order they arrive.
 */
export const pickTrouble = async (chances: Chances, text: string) => {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const dice = new DataView(hash).getUint32(0) / 2 ** 32;

  let sum = 0;

  for (const [because, chance] of Object.entries(chances)) {
    sum += chance;

    if (dice < sum && isReason(because)) {
      return because;
    }
  }

  return undefined;
};
