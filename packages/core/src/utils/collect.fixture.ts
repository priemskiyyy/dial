/** Everything that comes, as a list. */
export const collect = async <T>(all: AsyncIterable<T>) => {
  const got: T[] = [];

  for await (const one of all) {
    got.push(one);
  }

  return got;
};
