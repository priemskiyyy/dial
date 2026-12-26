import type { PreparedCall } from "src/types/internal/PreparedCall";
import type { Reply } from "src/types/internal/Reply";

/** Brings a call to them, or to a fake, and comes back with what became of it. */
export type Send = (prepared: PreparedCall) => Promise<Reply>;
