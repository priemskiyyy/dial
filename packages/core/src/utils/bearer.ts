import type { Authenticate } from "src/types/Authenticate";
import { NAME } from "src/utils/constants/NAME";

/**
 * Sends the secret as `Authorization: Bearer ...`.
 *
 * @example
 * ```ts
 * dial({ url, auth: bearer(env.PRINTS_SECRET), calls });
 * ```
 */
export const bearer = (secret: string): Authenticate => {
  const trimmed = secret.trim();

  if (trimmed === "") {
    throw new Error(`${NAME}: the secret is empty.`);
  }

  // `Headers` refuses such a secret as well, but prints it in the message.
  if (!/^[\x21-\x7e]+$/.test(trimmed)) {
    throw new Error(
      `${NAME}: the secret has a character that cannot stand in a header.`,
    );
  }

  return (headers) => {
    headers.set("authorization", `Bearer ${trimmed}`);
  };
};
