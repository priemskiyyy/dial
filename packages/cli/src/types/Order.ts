import type { StressPlan } from "@priemskiyyy/dial/testing";

/** What somebody typed behind `dial-stress`. */
export type Order =
  | { type: "help" }
  | {
      type: "stress";
      /** The module that exports the stress. */
      file: string;
      isJson: boolean;
      /** What the command line says in another way than the file. */
      changes: Omit<NonNullable<Parameters<StressPlan["run"]>[0]>, "connect">;
    };
