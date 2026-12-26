import type { Call } from "src/types/Call";
import type { CallArguments } from "src/types/CallArguments";
import type { GoodAnswer } from "src/types/internal/GoodAnswer";
import type { NamedAnswer } from "src/types/internal/NamedAnswer";
import type { SchemaOutput } from "src/types/SchemaOutput";
import type { Unavailable } from "src/types/Unavailable";

/**
 * A call that can be made. One described with `pages()` can also go through all of its pages.
 *
 * @example
 * ```ts
 * const get: Caller<typeof getPrint> = prints.prints.get;
 * ```
 */
export type Caller<C extends Call> = ((...given: CallArguments<C>) => Promise<
  // `Answer<C>`, written out so that a hover shows the answers and not the name of a type.
  GoodAnswer<C["output"], C["headers"]> | NamedAnswer<C["errors"]> | Unavailable
>) &
  (undefined extends C["next"]
    ? unknown
    : {
        /** Goes from page to page, and throws when one of them is away, also the first. */
        all: (
          ...given: CallArguments<C>
        ) => AsyncGenerator<SchemaOutput<C["output"]>, undefined, undefined>;
      });
