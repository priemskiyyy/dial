import type { Fields } from "src/types/internal/Fields";
import type { RuntimeCall } from "src/types/internal/RuntimeCall";
import type { Told } from "src/types/internal/Told";
import { isFields } from "src/utils/internal/isFields";
import { listHeaders } from "src/utils/internal/listHeaders";
import { readNamed } from "src/utils/internal/readNamed";
import { readShape } from "src/utils/internal/readShape";
import { readUnavailable } from "src/utils/internal/readUnavailable";
import { WrongTest } from "src/utils/internal/testing/WrongTest";

/** A real answer has more headers than those that somebody describes, so a schema that takes no others is wrong. */
const EVERY_TIME = { "content-type": "application/json" };

const readHeaders = (headers: unknown, refuse: (problem: string) => Error) => {
  const read = new Headers(EVERY_TIME);

  // `Headers` and `Map` have no names of their own, so nothing would arrive.
  if (!isFields(headers) || Symbol.iterator in headers) {
    throw refuse("its headers are no plain object");
  }

  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined) {
      continue;
    }

    if (typeof value !== "string") {
      throw refuse(`the header ${name} is no text`);
    }

    try {
      read.set(name, value);
    } catch {
      throw refuse(`no response can carry the header ${name}`);
    }
  }

  return read;
};

const HINT = 'Data with a status of its own is { status: "ok", data }.';

type Refuse = (problem: string) => Error;

/** The data as they come over the line: a date is a text there, and nothing at all is null. */
const carry = (data: unknown, refuse: Refuse) => {
  if (data === undefined) {
    return null;
  }

  try {
    const raw: unknown = JSON.parse(JSON.stringify(data));

    return raw;
  } catch {
    throw refuse("no JSON can carry it");
  }
};

const takeOnly = (said: Fields, parts: string[], refuse: Refuse) => {
  const unknown = Object.keys(said).find(
    (part) =>
      part !== "status" && said[part] !== undefined && !parts.includes(part),
  );

  if (unknown !== undefined) {
    throw refuse(`nobody reads ${unknown} beside this status. ${HINT}`);
  }
};

/** An answer that the call has a name for. One name may stand at two statuses, and each of them has data of its own, or none. */
const readName = async (
  { errors }: RuntimeCall,
  said: Fields,
  refuse: Refuse,
): Promise<Told> => {
  const named = Object.entries(errors).flatMap(([code, one]) => {
    const { name, data } = readNamed(one);

    if (name !== said["status"]) {
      return [];
    }

    return [{ name, data, status: Number.parseInt(code, 10) }];
  });

  const isDescribed = named.some(({ data }) => data !== undefined);

  takeOnly(said, isDescribed ? ["data"] : [], refuse);

  if (named.length === 0) {
    throw refuse(`this call has no such status. ${HINT}`);
  }

  if (!("data" in said)) {
    const bare = named.find(({ data }) => data === undefined);

    if (bare === undefined) {
      throw refuse(`it has no data, and "${named[0]?.name}" comes with some`);
    }

    const { name, status } = bare;

    return {
      reply: { type: "other", answer: { status: name } },
      raw: null,
      init: { status },
    };
  }

  const raw = carry(said["data"], refuse);
  let problem: unknown;

  for (const { name, data, status } of named) {
    if (data === undefined) {
      continue;
    }

    try {
      return await readShape(data, raw, refuse, (read): Told => ({
        reply: { type: "other", answer: { status: name, data: read } },
        raw,
        init: { status },
      }));
    } catch (error) {
      problem = error;
    }
  }

  throw problem;
};

/** Reads what a fake said as the reply of a company, or throws when no company could have said it. */
export const readTold = async (
  name: string,
  call: RuntimeCall,
  said: unknown,
): Promise<Told> => {
  const refuse = (problem: string) =>
    new WrongTest(
      `The fake of ${name} answers what the real one never could: ${problem}`,
    );

  const read = async (data: unknown, headers: Headers): Promise<Told> => {
    const { output, headers: described } = call;
    const raw = carry(data, refuse);
    const keep = (read: unknown) => read;

    return {
      reply: {
        type: "data",
        answer: {
          status: "ok",
          data: await readShape(output, raw, refuse, keep),
          ...(described && {
            headers: await readShape(
              described,
              listHeaders(headers),
              (problem) => refuse(`in its headers, ${problem}`),
              keep,
            ),
          }),
        },
        headers,
      },
      raw,
      init: { status: 200 },
    };
  };

  if (!isFields(said) || said["status"] === undefined) {
    return read(said, new Headers(EVERY_TIME));
  }

  if (said["status"] === "ok") {
    takeOnly(said, ["data", "headers"], refuse);

    if (!("data" in said)) {
      throw refuse(`it has no data. ${HINT}`);
    }

    return read(said.data, readHeaders(said["headers"] ?? {}, refuse));
  }

  if (said["status"] === "unavailable") {
    takeOnly(said, ["because", "again"], refuse);

    return {
      reply: { type: "other", answer: readUnavailable(said, refuse) },
      raw: null,
      init: {},
    };
  }

  return readName(call, said, refuse);
};
