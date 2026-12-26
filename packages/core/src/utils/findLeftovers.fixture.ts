import { getEventListeners } from "node:events";
import { types } from "node:util";

/** What still hangs on a signal: who listens to it, and the signals that were made from it, which Node keeps in a set of its own. */
export const findLeftovers = (signal: AbortSignal) => {
  const kept: unknown[] = Object.getOwnPropertySymbols(signal).map(
    (name): unknown => Object.getOwnPropertyDescriptor(signal, name)?.value,
  );

  return [
    ...getEventListeners(signal, "abort"),
    ...kept.filter((one) => types.isSet(one)).flatMap((set) => [...set]),
  ];
};
