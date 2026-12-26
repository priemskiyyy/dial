import type { ApiPart } from "src/types/internal/ApiPart";
import type { RuntimeApi } from "src/types/internal/RuntimeApi";
import type { RuntimeTestable } from "src/types/internal/RuntimeTestable";

const isOne = (given: RuntimeTestable): given is RuntimeApi => "~dial" in given;

/** The one API that a test tool was given, or every one of several. */
export const listApis = (given: RuntimeTestable): ApiPart[] => {
  if (isOne(given)) {
    return [{ group: [], definition: given["~dial"] }];
  }

  return Object.entries(given).map(([name, api]) => ({
    group: [name],
    definition: api["~dial"],
  }));
};
