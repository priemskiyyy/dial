import { inspect } from "node:util";
import { z } from "zod";
import { call, dial } from "../../packages/core/dist/index.js";
import { keepPromises } from "./promises.mjs";

const createApi = (url, options) =>
  dial({
    url,
    ...options,
    calls: { read: call("GET /ok", { output: z.object({ n: z.number() }) }) },
  });

let shared;

const REACTIONS = {
  "/promises": async (places) => `${await keepPromises(places)} promises`,
  // Everybody uses the one that the first visitor made.
  "/shared": async ({ company }) => {
    if (shared === undefined) {
      shared = createApi(company);
    }

    const { status } = await shared.read();

    return status;
  },
  // A limit works for one visitor at a time only, as no request can wake another.
  "/limited": async ({ company }) => {
    const limit = { times: 2, per: "100ms" };
    const api = createApi(company, { limit });
    const answers = await Promise.all([api.read(), api.read(), api.read()]);

    return answers.map(({ status }) => status).join(" ");
  },
};

export default {
  async fetch(request) {
    const { pathname, searchParams } = new URL(request.url);

    try {
      const places = JSON.parse(searchParams.get("places"));

      return new Response(await REACTIONS[pathname](places));
    } catch (error) {
      return new Response(inspect(error), { status: 500 });
    }
  },
};
