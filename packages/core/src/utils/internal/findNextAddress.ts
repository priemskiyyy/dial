import { DialError } from "src/utils/DialError";

/** The address of the next page. It is only as good as their answer, and the secret goes there. `seen` holds the pages before it. No message repeats an address, as a filter may hold the name of a person. */
export const findNextAddress = (
  title: string,
  next: string,
  address: string,
  seen: Set<string>,
) => {
  const from = new URL(address);

  if (!URL.canParse(next, from)) {
    throw new DialError(
      "unexpected",
      `${title} says that its next page is at something that is no address.`,
    );
  }

  const to = new URL(next, from);

  if (to.origin !== from.origin) {
    throw new DialError(
      "unexpected",
      `${title} says that its next page is at ${to.origin}. The secret does not go there.`,
    );
  }

  if (to.username !== "" || to.password !== "") {
    throw new DialError(
      "unexpected",
      `${title} says that its next page is at an address with a secret of its own.`,
    );
  }

  // Nobody sends it, so two pages that differ only here are the same one.
  to.hash = "";

  if (seen.has(to.href)) {
    throw new DialError(
      "unexpected",
      `${title} says that its page ${seen.size + 1} is one that it gave already. That would never end.`,
    );
  }

  return to.href;
};
