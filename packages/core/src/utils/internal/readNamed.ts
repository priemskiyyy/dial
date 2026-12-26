import type { ErrorNames } from "src/types/ErrorNames";
import type { StandardSchema } from "src/types/StandardSchema";

/** A name as if it had been written the long way. It has `data` only where they are described. */
export const readNamed = (
  one: ErrorNames[number],
): { name: string; data?: StandardSchema } => {
  if (typeof one === "string") {
    return { name: one };
  }

  return one;
};
