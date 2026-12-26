import type { CallTree } from "src/types/CallTree";
import type { Connect } from "src/types/testing/Connect";
import type { Stress } from "src/types/testing/Stress";
import type { StressReport } from "src/types/testing/StressReport";

/**
 * A stress that did not begin yet. The command `dial-stress` runs the one that a file exports by default.
 *
 * @example
 * ```ts
 * const manyOrders: StressPlan = stress(prints, options);
 *
 * await manyOrders.run({ times: 10_000 });
 * ```
 */
export type StressPlan<T extends CallTree = CallTree> = {
  /** Runs it, and says what came of it. Problems are in the report, so it only throws when it could not begin. */
  run: (
    changes?: Pick<Stress, "atOnce" | "seed" | "times"> & {
      connect?: Connect | undefined;
    },
  ) => Promise<StressReport<T>>;
};
