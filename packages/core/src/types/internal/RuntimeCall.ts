import type { Call } from "src/types/Call";
import type { NextPage } from "src/types/NextPage";

/** A call as the code sees it: it knows no page of its own, so it hands over what the schema let through. */
export type RuntimeCall = Omit<Call, "next"> & {
  next: NextPage<unknown> | undefined;
};
