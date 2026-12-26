/** The error that a promise ends with. Throws when it does not end with one. */
export const catchError = async (asked: Promise<unknown>) => {
  try {
    await asked;
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
  }

  throw new Error("There was no error.");
};
