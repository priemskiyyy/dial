import type { StandardSchema } from "src/types/StandardSchema";

/** A name with the status that it stands for, and what comes with it. */
export type Named = {
  name: string;
  status: number;
  data: StandardSchema | undefined;
};
