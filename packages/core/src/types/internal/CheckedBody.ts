import type { Hint } from "src/types/Hint";
import type { Route } from "src/types/Route";

/** Refuses a form where nothing is sent but an address. */
export type CheckedBody<
  R extends Route,
  Body extends "form" | undefined,
> = Body extends "form"
  ? R extends `GET ${string}`
    ? Hint<"A GET has no body, so it cannot be a form. Its input stands in the address already">
    : unknown
  : unknown;
