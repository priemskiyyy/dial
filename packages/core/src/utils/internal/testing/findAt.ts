import { isFields } from "src/utils/internal/isFields";

/** What stands at the end of a path, or `undefined`. A group that is named `toString` is not the one that every object has. */
export const findAt = (tree: object, path: string[]) => {
  let found: unknown = tree;

  for (const key of path) {
    if (!isFields(found) || !Object.hasOwn(found, key)) {
      return undefined;
    }

    found = found[key];
  }

  return found;
};
