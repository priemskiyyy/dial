import type { StandardSchema } from "src/types/StandardSchema";

/**
 * What a schema gives back, after its defaults and transforms. It is exported because a helper around `pages()` has it in its own type.
 *
 * @example
 * ```ts
 * const print: SchemaOutput<typeof Print> = { id: "print-1", state: "SENT" };
 * ```
 */
export type SchemaOutput<Schema extends StandardSchema> = NonNullable<
  Schema["~standard"]["types"]
>["output"];
