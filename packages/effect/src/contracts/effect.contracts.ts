import type { Unavailable } from "@priemskiyyy/dial";
import { Effect } from "effect";
import { forEffect } from "src/index";
import type { Failure } from "src/index";
import { openPrints } from "src/utils/prints.fixture";

// Wrong on purpose. `pnpm test:contracts` reads what TypeScript says about it.

const prints = openPrints();
const printer = forEffect(prints);
const get = printer.prints.get({ print: "1" });

type Identity<T> = <U>(value: U) => U extends T ? 1 : 2;
type Equal<A, B> = Identity<A> extends Identity<B> ? true : false;
type Get = (typeof prints)["~dial"]["calls"]["prints"]["get"];
type Because = Unavailable["because"];

true satisfies Equal<Effect.Success<typeof get>, { id: string }>;
true satisfies Equal<Effect.Error<typeof get>, Failure<Get>>;
true satisfies Equal<
  Effect.Error<typeof get>["_tag"],
  "not found" | "unavailable"
>;
true satisfies Equal<
  Extract<Failure<Get>, { _tag: "unavailable" }>["because"],
  Because
>;

// A name with data brings them along.
type Order = (typeof prints)["~dial"]["calls"]["prints"]["order"];

true satisfies Equal<
  Extract<Failure<Order>, { _tag: "no money" }>,
  { _tag: "no money"; data: { missing: number } }
>;

// Its headers stand beside the data, where the call describes them.
const upload = printer.prints.upload({ print: "1" });

true satisfies Equal<
  Effect.Success<typeof upload>,
  { data: null; headers: { location: string } }
>;

// Handled completely, so nothing is left to fail with.
const handled = get.pipe(
  Effect.catchTags({
    "not found": () => Effect.succeed({ id: "nobody" }),
    unavailable: ({ again }) => Effect.succeed({ id: again.in }),
  }),
);

true satisfies Equal<Effect.Error<typeof handled>, never>;

const run = <A>(effect: Effect.Effect<A>) => Effect.runPromise(effect);

await run(handled);

// @ts-expect-error an answer that nobody handles
await run(get);

await run(
  // @ts-expect-error one of the two is still there
  get.pipe(Effect.catchTag("not found", () => Effect.succeed({ id: "" }))),
);

const mistakes = [
  // @ts-expect-error a tag that this call never has
  get.pipe(Effect.catchTag("no money", () => Effect.succeed({ id: "" }))),

  // @ts-expect-error a write that costs money needs a key here too
  printer.prints.order({ text: "x" }),

  // @ts-expect-error a name in the path was forgotten
  printer.prints.get({}),

  // @ts-expect-error a call that is not there
  printer.prints.cancel({ print: "1" }),

  // @ts-expect-error the description of the API is no call
  printer["~dial"],
];

mistakes satisfies unknown[];
