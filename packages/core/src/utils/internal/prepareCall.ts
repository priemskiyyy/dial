import type { Fields } from "src/types/internal/Fields";
import type { PreparedCall } from "src/types/internal/PreparedCall";
import { DialError } from "src/utils/DialError";
import { getMessage } from "src/utils/internal/getMessage";
import { isFields } from "src/utils/internal/isFields";
import { readShape } from "src/utils/internal/readShape";

// `\B` is not right behind a letter. Google writes `/messages:send`, and means the colon.
const PATH_NAME = /\B:(\w+)/g;

/** Whether a value stays one part of a path, for whoever reads the address. */
const isPathPart = (value: unknown): value is string => {
  if (typeof value !== "string" || value === "") {
    return false;
  }

  // Half of an emoji cannot be encoded.
  if (/\p{Surrogate}/u.test(value)) {
    return false;
  }

  // Encoded or not, `..` climbs out. Some servers decode a slash before they look, so this looks behind it too.
  return !value.split(/[\\/]/).some((part) => part === "." || part === "..");
};

const createInputError = (title: string, problem: string) =>
  new DialError("wrong input", `${title} ${problem}`);

const fillPath = (title: string, path: string, input: Fields) =>
  path.replace(PATH_NAME, (_match, field: string) => {
    const value = input[field];

    if (!isPathPart(value)) {
      throw createInputError(
        title,
        `needs \`${field}\`, a text that can be one part of a path.`,
      );
    }

    return encodeURIComponent(value);
  });

/** JSON makes `{}` out of a `Set` and `null` out of a `NaN`, and says nothing. */
const isLost = (value: unknown) => {
  if (typeof value === "number") {
    return !Number.isFinite(value);
  }

  return (
    isFields(value) &&
    Object.prototype.toString.call(value) !== "[object Object]"
  );
};

/** Whether a value has one obvious spelling in an address or a form. */
const isWord = (value: unknown): value is string | number | bigint | boolean =>
  /^(?:string|number|bigint|boolean)$/.test(typeof value) && !isLost(value);

/** What came as JSON may be anything, whatever the types were told. */
const checkFields = (title: string, value: unknown) => {
  if (!isFields(value)) {
    throw createInputError(title, "takes the fields of an object.");
  }

  return value;
};

const formatWords = (title: string, given: unknown) => {
  const fields = checkFields(title, given);
  const words = new URLSearchParams();

  for (const [field, value] of Object.entries(fields)) {
    if (value === undefined) {
      continue;
    }

    // A list is its field once for each value. An empty one would be gone, and look like no filter at all.
    const all = [value].flat();

    if (all.length === 0 || !all.every(isWord)) {
      throw createInputError(
        title,
        `cannot send \`${field}\`. Only text, numbers, booleans and lists of them can stand in an address or a form, and no empty list.`,
      );
    }

    for (const one of all) {
      words.append(field, `${one}`);
    }
  }

  return words.toString();
};

const checkKey = ({
  title,
  call,
  key,
}: Pick<PreparedCall, "title" | "call" | "key">) => {
  if (key === undefined && call.key !== "required") {
    return;
  }

  // An empty key is none for them, so the second try would be a second order.
  if (
    typeof key !== "string" ||
    !/^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/.test(key)
  ) {
    throw createInputError(
      title,
      "needs a `key` in plain ASCII that names this one intention.",
    );
  }
};

/** `value` went through its `toJSON` already, as a date does, and `this[field]` did not. */
function refuseLost(this: Fields, field: string, value: unknown) {
  const given = this[field];

  if (
    isLost(value) ||
    ArrayBuffer.isView(given) ||
    // A date that is none.
    (value === null && given !== null) ||
    // In an object these are left out, and in a list they are `null`.
    (Array.isArray(this) &&
      /^(?:undefined|function|symbol)$/.test(typeof value))
  ) {
    throw new Error(`\`${field}\` would be lost.`);
  }

  return value;
}

const formatBody = (
  { title, call }: Pick<PreparedCall, "title" | "call">,
  fields: unknown,
) => {
  if (call.body === "form") {
    return formatWords(title, fields);
  }

  try {
    return JSON.stringify(fields, refuseLost);
  } catch (error) {
    throw createInputError(
      title,
      `cannot send this as JSON: ${getMessage(error)}`,
    );
  }
};

/** Checks everything that a caller gave, before anything is sent. Whoever changes the input behind the call changes nothing any more. */
export const prepareCall = async ({
  url,
  keep,
  ...given
}: Omit<PreparedCall, "address" | "page" | "body"> & {
  url: string;
  keep: (input: Fields) => Fields;
}): Promise<PreparedCall> => {
  const { title, call, input } = given;

  checkKey(given);
  checkFields(title, input);

  const [method, path = ""] = call.route.split(/ (.*)/s);

  const prepared = {
    ...given,
    input: keep(input),
    address: `${url}${fillPath(title, path, input)}`,
    page: null,
    body: undefined,
  };

  if (call.input === undefined) {
    return prepared;
  }

  const names = Array.from(path.matchAll(PATH_NAME), ([, field]) => field);

  return readShape(
    call.input,
    Object.fromEntries(
      Object.entries(input).filter(([field]) => !names.includes(field)),
    ),
    (problem) => createInputError(title, `was given a wrong input: ${problem}`),
    (fields) => {
      if (method !== "GET") {
        return { ...prepared, body: formatBody(given, fields) };
      }

      const search = formatWords(title, fields);

      if (search === "") {
        return prepared;
      }

      const mark = path.includes("?") ? "&" : "?";

      return { ...prepared, address: `${prepared.address}${mark}${search}` };
    },
  );
};
