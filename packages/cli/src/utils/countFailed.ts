import { getMessage } from "src/utils/getMessage";

/** What failed while nobody waited for it, as problems of the report. */
export const countFailed = (failed: unknown[]) => {
  const messages = failed.map(
    (error) => `Nobody waited for it: ${getMessage(error)}`,
  );

  return [...new Set(messages)].map((message) => ({
    message,
    times: messages.filter((one) => one === message).length,
  }));
};
