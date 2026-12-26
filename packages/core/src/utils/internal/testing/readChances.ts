import type { Chances } from "src/types/internal/Chances";
import type { Stress } from "src/types/testing/Stress";
import { NAME } from "src/utils/constants/NAME";

const DEFAULT = {
  broken: 0.05,
  "too busy": 0.05,
  offline: 0.05,
  // Each of these costs a whole timeout.
  "too slow": 0.01,
} satisfies Chances;

/** How likely each trouble is, with those that nobody mentioned. */
export const readChances = (troubles: Stress["troubles"]): Chances => {
  const chances = { ...DEFAULT, ...troubles };
  const all = Object.values(chances);
  const sum = all.reduce((total, chance) => total + chance, 0);

  if (all.some((chance) => !(chance >= 0)) || !(sum <= 1)) {
    throw new Error(
      `${NAME}: the troubles are chances from 0 to 1, and together they are 1 at most.`,
    );
  }

  return chances;
};
