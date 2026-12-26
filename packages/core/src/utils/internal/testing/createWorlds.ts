import type { Sent } from "src/types/testing/Sent";
import { createWorld } from "src/utils/internal/testing/createWorld";

/** A world for each company. Two APIs at one origin are the same company, so they share its book of keys. */
export const createWorlds = (answers: object, done: Sent[]) => {
  const worlds = new Map<string, ReturnType<typeof createWorld>>();

  return (url: string) => {
    const { origin } = new URL(url);
    const world = worlds.get(origin) ?? createWorld(answers, done);

    worlds.set(origin, world);

    return world;
  };
};
