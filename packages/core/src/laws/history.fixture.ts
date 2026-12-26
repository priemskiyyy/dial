import fc from "fast-check";
import type { says } from "src/laws/says.fixture";

export type Says = keyof typeof says;

/** What the company does with one request. It may do what was asked for, and still fail to say so. */
export type Act = {
  says: Says;
  /** Whether it did it, before it said anything. */
  isDone: boolean;
  /** The seconds in its `Retry-After`. */
  asks: number | null;
};

/** What `auth` does for one try. It has the secret, fetches a fresh one, or finds nobody who has one, with or without a wait. */
export type Secret = "is there" | "is fetched" | "is away" | "stays away";

/** `add` is a write that costs money and has no key, `pay` is one that has a key. */
export type Kind = "read" | "replace" | "remove" | "add" | "pay";

/** A few calls, one after the other, and a company that does one act for each request it hears. When the acts are over, all is well, and so is it with the secrets, of which each try takes one. */
export type History = {
  tries: number;
  /** What `Math.random` says, from 0 to almost 1. */
  chance: number;
  calls: { kind: Kind; job: number }[];
  acts: Act[];
  secrets: Secret[];
};

const act = (says: Says[], isDone: boolean[], asks: (number | null)[]) =>
  fc.record({
    says: fc.constantFrom(...says),
    isDone: fc.constantFrom(...isDone),
    asks: fc.constantFrom(...asks),
  });

// 5 and 6 are the two sides of what anybody waits for, and 0 is a wait that is none.
const waits = [null, 0, 1, 5, 6, 90];

const acts = (silent: Says[]): fc.Arbitrary<Act> =>
  fc.oneof(
    {
      weight: 2,
      arbitrary: act(["all is well", "it is created"], [true], [null]),
    },
    {
      weight: 2,
      // They refuse, so they did nothing.
      arbitrary: act(
        [
          "there is no such thing",
          "who are you",
          "you may not",
          "ask over there",
          "I am a teapot",
        ],
        [false],
        [null],
      ),
    },
    {
      weight: 1,
      arbitrary: act(
        ["in another shape", "a page for people", "done, without a word"],
        [true, false],
        [null],
      ),
    },
    {
      weight: 5,
      arbitrary: act(
        [
          "something broke",
          "something behind it broke",
          "that took too long",
          "nothing, and the line is cut",
          ...silent,
        ],
        [true, false],
        [null],
      ),
    },
    { weight: 2, arbitrary: act(["closed for now"], [true, false], waits) },
    { weight: 2, arbitrary: act(["too many of you"], [false], waits) },
    { weight: 3, arbitrary: act(["that is in the way"], [false], waits) },
  );

/** Every history, with or without a company that says nothing for longer than a try may take. */
export const createHistories = (silent: Says[]): fc.Arbitrary<History> =>
  fc.record({
    tries: fc.integer({ min: 1, max: 4 }),
    chance: fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
    calls: fc.array(
      fc.record({
        kind: fc.oneof(
          {
            weight: 1,
            arbitrary: fc.constantFrom<Kind>("read", "replace", "remove"),
          },
          // What costs money comes most often.
          { weight: 1, arbitrary: fc.constant<Kind>("add") },
          { weight: 3, arbitrary: fc.constant<Kind>("pay") },
        ),
        // Few jobs, so that the same one often comes again.
        job: fc.nat(1),
      }),
      { minLength: 1, maxLength: 4 },
    ),
    acts: fc.array(acts(silent), { maxLength: 10 }),
    secrets: fc.array(
      fc.oneof(
        {
          weight: 4,
          arbitrary: fc.constantFrom<Secret>("is there", "is fetched"),
        },
        {
          weight: 1,
          arbitrary: fc.constantFrom<Secret>("is away", "stays away"),
        },
      ),
      { maxLength: 10 },
    ),
  });
