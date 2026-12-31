import type { Fields } from "src/types/internal/Fields";
import { isFields } from "src/utils/internal/isFields";

const isPlain = (value: unknown): value is Fields => {
  if (!isFields(value)) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  // Another realm, such as the one of `fetch` in a test with Jest, has an `Object.prototype` of its own.
  return prototype === null || Object.getPrototypeOf(prototype) === null;
};

/** Also one of another realm, which is no `instanceof` our `Date`. */
const isDate = (value: unknown): value is Date =>
  Object.prototype.toString.call(value) === "[object Date]";

/** Asks the copy, and the original when that is a `TypeError`, as only the original has what is private (`#id`). */
const askEither = (
  [copy, original]: [unknown, unknown],
  ask: (one: unknown) => unknown,
) => {
  try {
    return ask(copy);
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }

    return ask(original);
  }
};

/** An input as it was at the call, for whoever looks at it afterwards. It may hold itself. What has a class of its own inside of it is not taken apart. */
export const copyInput = (input: Fields) => {
  const copies = new Map<unknown, unknown>();

  const copyValue = (value: unknown): unknown => {
    if (isDate(value)) {
      return new Date(value);
    }

    if (copies.has(value)) {
      return copies.get(value);
    }

    if (Array.isArray(value)) {
      const given: unknown[] = value;
      const list: unknown[] = [];

      copies.set(value, list);

      for (const one of given) {
        list.push(copyValue(one));
      }

      return list;
    }

    if (isPlain(value)) {
      return copyFields(value);
    }

    return value;
  };

  const copyFields = (fields: Fields) => {
    const copy: Fields = {};

    copies.set(fields, copy);

    for (const [name, value] of Object.entries(fields)) {
      copy[name] = copyValue(value);
    }

    return copy;
  };

  const fields = copyFields(input);

  if (isPlain(input)) {
    return fields;
  }

  // Its fields are kept as they were, and its getters and methods see these.
  return new Proxy(fields, {
    get: (copy, name, self: unknown) => {
      if (Object.hasOwn(copy, name)) {
        const field: unknown = Reflect.get(copy, name);

        return field;
      }

      const value = askEither([self, input], (one) =>
        Reflect.get(input, name, one),
      );

      if (typeof value !== "function" || name === "constructor") {
        return value;
      }

      return (...given: unknown[]) =>
        askEither([self, input], (one): unknown =>
          Reflect.apply(value, one, given),
        );
    },
  });
};
