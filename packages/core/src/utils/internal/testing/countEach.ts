/** How often each text is in there, in the order of their first time. */
export const countEach = (texts: string[]): { [text: string]: number } => {
  const counts = new Map<string, number>();

  for (const text of texts) {
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }

  return Object.fromEntries(counts);
};
