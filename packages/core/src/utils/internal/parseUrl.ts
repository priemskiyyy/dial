import { NAME } from "src/utils/constants/NAME";

/** Where their API begins, without a slash at the end. Whatever `fetch` would refuse is refused here, at the start. */
export const parseUrl = (url: string) => {
  // `new URL` throws as well, but writes the address into its error, with whatever is in there.
  if (!URL.canParse(url)) {
    throw new Error(`${NAME}: the address is no URL. It begins with https://.`);
  }

  const { protocol, username, password, search, hash, origin, pathname } =
    new URL(url);

  if (protocol !== "https:" && protocol !== "http:") {
    throw new Error(`${NAME}: ${protocol} is not a line that one can call.`);
  }

  if (username !== "" || password !== "") {
    throw new Error(
      `${NAME}: the address holds a secret. Give it to \`auth\`, which puts it into a header.`,
    );
  }

  if (search !== "" || hash !== "") {
    throw new Error(
      `${NAME}: the address has a \`?\` or a \`#\`. A path comes after it, so it cannot.`,
    );
  }

  return `${origin}${pathname}`.replace(/\/+$/, "");
};
