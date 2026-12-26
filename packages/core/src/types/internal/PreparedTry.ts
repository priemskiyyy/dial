import type { PreparedCall } from "src/types/internal/PreparedCall";

/** One try of a call. `canBeDone` says that an earlier one may have reached them, and that nobody heard what became of it. */
export type PreparedTry = PreparedCall & { canBeDone: boolean };
