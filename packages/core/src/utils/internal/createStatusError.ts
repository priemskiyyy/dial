import type { Verdict } from "src/types/internal/Verdict";
import { DialError } from "src/utils/DialError";

type Fault = Exclude<Verdict["type"], "good" | "named" | "unavailable">;

type Details = {
  title: string;
  status: number;
  text: string;
  /** What else somebody has to know, as a sentence. */
  hint: string;
};

const LONGEST_EXCERPT = 200;

const ERRORS = {
  refused: ({ title, status }) =>
    new DialError(
      "refused",
      `${title} does not accept the secret (${status}).`,
    ),
  redirect: ({ title, status }) =>
    new DialError(
      "unexpected",
      `${title} was sent to another address (${status}), and the secret does not go along. Write the right one in \`url\`.`,
    ),
  unexpected: ({ title, status, text, hint }) =>
    new DialError(
      "unexpected",
      `${title} answered ${status}: ${text.slice(0, LONGEST_EXCERPT)}${hint}`,
    ),
} satisfies { [Type in Fault]: (details: Details) => DialError };

/** The error for a status that nobody can act on while the program runs. */
export const createStatusError = (type: Fault, details: Details) =>
  ERRORS[type](details);
