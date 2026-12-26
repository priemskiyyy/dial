/** What an error says. Not everything that somebody throws is one. */
export const getMessage = (error: unknown) => {
  if (error instanceof Error) {
    return error.message;
  }

  return "Something was thrown that is no error.";
};
