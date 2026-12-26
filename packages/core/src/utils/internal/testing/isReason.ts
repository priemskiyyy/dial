import type { Unavailable } from "src/types/Unavailable";
import { REASONS } from "src/utils/constants/REASONS";

/** Whether somebody can be away for this reason. */
export const isReason = (value: unknown): value is Unavailable["because"] =>
  typeof value === "string" && Object.hasOwn(REASONS, value);
