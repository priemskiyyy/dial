import type { StressPlan } from "@priemskiyyy/dial/testing";

const isPlan = (value: unknown): value is StressPlan =>
  typeof value === "object" &&
  value !== null &&
  "run" in value &&
  typeof value.run === "function";

/** The stress that this module exports by default, or `undefined` when it does not. */
export const findPlan = (loaded: unknown) => {
  if (typeof loaded !== "object" || loaded === null || !("default" in loaded)) {
    return undefined;
  }

  const { default: plan } = loaded;

  if (!isPlan(plan)) {
    return undefined;
  }

  return plan;
};
