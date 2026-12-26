import type { ErrorNames } from "src/types/ErrorNames";
import type { Named } from "src/types/internal/Named";
import type { RuntimeCall } from "src/types/internal/RuntimeCall";
import type { Trouble } from "src/types/internal/Trouble";
import { isGood } from "src/utils/internal/isGood";
import { readNamed } from "src/utils/internal/readNamed";

type State = {
  /** They did it for this key already. */
  isDone: boolean;
  /** Dial asks more than once, so what they did for the first try can be told by the last one. */
  isRepeated: boolean;
};

// What happens most comes first, and so does its story.
const FAILS = [
  { type: "fails", because: "broken" },
  { type: "fails", because: "too busy" },
  { type: "fails", because: "too slow" },
  { type: "fails", because: "offline" },
] satisfies Trouble[];

const LOST = [
  { type: "is lost", because: "offline" },
  { type: "is lost", because: "too slow" },
  { type: "is lost", because: "broken" },
  { type: "is lost", because: "too busy" },
] satisfies Trouble[];

/** Each name once, and once more where another status has it with other data, or did what it was asked for. */
const listNames = (errors: ErrorNames, statuses = Object.keys(errors)) => {
  const names: Named[] = [];

  for (const text of statuses) {
    const status = Number.parseInt(text, 10);
    const one = errors[status];

    if (one === undefined) {
      continue;
    }

    const { name, data } = readNamed(one);

    const isKnown = names.some(
      (other) =>
        other.name === name &&
        other.data === data &&
        isGood(other.status) === isGood(status),
    );

    if (!isKnown) {
      names.push({ name, status, data });
    }
  }

  return names;
};

/** With a key, the second try gets the answer of the first one. */
const listGone = ({ route, errors, key }: RuntimeCall): Trouble[] => {
  if (key !== undefined || !route.startsWith("DELETE ")) {
    return [];
  }

  return listNames(errors, ["404", "410"]).map((one) => ({
    type: "is gone",
    ...one,
  }));
};

/** Everything that can go wrong with this call: whatever it can answer, but for `ok`. */
export const listTroubles = (
  call: RuntimeCall,
  { isDone, isRepeated }: State,
): Trouble[] => {
  const { route, errors } = call;

  // So they cannot refuse it any more.
  if (isDone) {
    return FAILS;
  }

  const answered = listNames(errors).map(
    (one) => ({ type: "is answered", ...one }) satisfies Trouble,
  );

  // Nobody can tell whether a read was lost before it or behind it.
  if (route.startsWith("GET ")) {
    return [...FAILS, ...answered];
  }

  // Who is too busy did not even begin, unless it was for an earlier try.
  if (!isRepeated) {
    return [
      ...FAILS,
      ...LOST.filter(({ because }) => because !== "too busy"),
      ...answered,
    ];
  }

  return [...FAILS, ...LOST, ...answered, ...listGone(call)];
};
