import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { findFile } from "./resolve.mjs";
import "./company.mjs";

// Lets Node run a fence as it is written.
registerHooks({
  resolve: (specifier, context, next) => {
    const file = findFile(specifier);

    if (file === undefined) {
      return next(specifier, context);
    }

    return next(pathToFileURL(file).href, context);
  },
});
