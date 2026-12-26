import type { ApiPart } from "src/types/internal/ApiPart";
import type { Send } from "src/types/internal/Send";
import { createCallers } from "src/utils/internal/createCallers";
import { copyInput } from "src/utils/internal/testing/copyInput";

/** The APIs in the shape that they were given in, but every call goes to `choose`. */
export const openApis = <Part extends ApiPart>(
  parts: Part[],
  choose: (part: Part) => Send,
): object => {
  const opened: { [name: string]: object } = {};

  for (const part of parts) {
    const { group, definition } = part;
    const { calls, url } = definition;

    const api = {
      ...createCallers(calls, url, choose(part), copyInput, group),
      "~dial": definition,
    };

    const [name] = group;

    if (name === undefined) {
      return api;
    }

    opened[name] = api;
  }

  return opened;
};
