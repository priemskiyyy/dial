import type { SchemaOutput } from "src/types/SchemaOutput";
import type { StandardSchema } from "src/types/StandardSchema";

/** What a call answers when all is well. The `headers` are in it where the call describes them. */
export type GoodAnswer<
  Output extends StandardSchema,
  Head extends StandardSchema | undefined,
> = Head extends StandardSchema
  ? { status: "ok"; data: SchemaOutput<Output>; headers: SchemaOutput<Head> }
  : { status: "ok"; data: SchemaOutput<Output> };
