import { call, dial, pages } from "@priemskiyyy/dial";
import type {
  CallDefinition,
  ErrorNames,
  Route,
  StandardSchema,
} from "@priemskiyyy/dial";
import { forEffect } from "@priemskiyyy/dial-effect";
import { fake, stress } from "@priemskiyyy/dial/testing";
import { z } from "zod";
import { prints } from "./prints.js";

// What somebody exports from a package of their own. TypeScript writes its types down, and can only use names that Dial exports.

export const order = (quote: string, key: string) =>
  forEffect(prints).order({ quote }, { key });

export const printer = forEffect(prints);

export const describe = <
  const R extends Route,
  Input extends StandardSchema | undefined,
  Output extends StandardSchema,
  const Errors extends ErrorNames,
  Key extends "required" | undefined,
>(
  route: R,
  definition: CallDefinition<R, Input, Output, Errors, Key>,
) => call(route, definition);

export const list = <
  const Path extends string,
  Page extends z.ZodType<{ next: string | null }>,
>(
  path: Path,
  output: Page,
) => pages(call(`GET /${path}`, { output }), ({ next }) => next);

const Made = z.object({ id: z.string() });

export const create = <
  const R extends Route,
  Input extends StandardSchema,
  const Errors extends ErrorNames = Record<never, never>,
>(
  route: R,
  {
    input,
    errors,
  }: Pick<
    CallDefinition<R, Input, typeof Made, Errors, "required">,
    "input" | "errors"
  >,
) =>
  call<R, typeof Made, Input, Errors, "required">(route, {
    input,
    errors,
    output: Made,
    key: "required",
  });

/** Something around any call, such as a clock. */
export const measure =
  <Given extends unknown[], Answer>(
    ask: (...given: Given) => Promise<Answer>,
  ) =>
  async (...given: Given) => {
    const begun = performance.now();
    const answer = await ask(...given);

    return { answer, took: performance.now() - begun };
  };

export const timed = measure(prints.order);

export const open = (url: string) =>
  dial({ url, calls: prints["~dial"].calls });

export const faked = fake(prints, {});

export const plan = stress(prints, {
  answers: () => ({ order: () => ({ id: "1" }) }),
  act: async (api) => api.order({ quote: "x" }, { key: "job-1" }),
});
