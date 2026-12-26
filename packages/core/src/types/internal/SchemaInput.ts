import type { StandardSchema } from "src/types/StandardSchema";

/** What a schema takes, before its defaults and transforms. */
export type SchemaInput<Schema extends StandardSchema> = NonNullable<
  Schema["~standard"]["types"]
>["input"];
