import type { RuntimeCall } from "src/types/internal/RuntimeCall";

/** Doing it twice changes nothing there, or the key makes sure of it. */
export const isRepeatable = ({ route, key }: RuntimeCall) =>
  key === "required" || /^(?:GET|PUT|DELETE) /.test(route);
