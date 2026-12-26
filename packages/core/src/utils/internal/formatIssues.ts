import type { StandardIssue } from "src/types/StandardIssue";

const MOST_ISSUES = 5;
const LONGEST_TEXT = 500;

const formatIssue = ({ path, message }: StandardIssue) => {
  const place = Array.from(path ?? [], (segment) =>
    (typeof segment === "object" ? segment.key : segment).toString(),
  ).join(".");

  if (place === "") {
    return message;
  }

  return `${place}: ${message}`;
};

/** What is wrong, and where. Only what the schema says about it, never the value itself. */
export const formatIssues = (issues: ArrayLike<StandardIssue>) =>
  Array.from(issues)
    .slice(0, MOST_ISSUES)
    .map(formatIssue)
    .join("; ")
    .slice(0, LONGEST_TEXT);
