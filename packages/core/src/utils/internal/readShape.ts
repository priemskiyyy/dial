import type { StandardSchema } from "src/types/StandardSchema";
import { formatIssues } from "src/utils/internal/formatIssues";

/**
 * The value as the schema gives it back. If it does not fit, `refuse` makes the error out of what is wrong.
 *
 * Nothing at all comes as `null`, and some schemas only know `undefined` for it, such as `z.void()`.
 *
 * With a schema that answers at once, `take` gets the value before this function gives anything back. So nobody can change it in between.
 */
export const readShape = async <Taken>(
  schema: StandardSchema,
  value: unknown,
  refuse: (problem: string) => Error,
  take: (value: unknown) => Taken,
) => {
  const read = schema["~standard"].validate(value);
  const result = "then" in read ? await read : read;

  // Some libraries answer a good value with `issues: undefined`.
  if (result.issues === undefined) {
    return take(result.value);
  }

  if (value === null) {
    const nothing = await schema["~standard"].validate(undefined);

    if (nothing.issues === undefined) {
      return take(nothing.value);
    }
  }

  throw refuse(formatIssues(result.issues));
};
