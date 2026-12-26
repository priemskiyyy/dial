/** The headers of a response as the fields of an object. One that came more than once is one text, with commas in between. */
export const listHeaders = (headers: Headers) =>
  Object.fromEntries(
    Array.from(headers.keys(), (name) => [name, headers.get(name)]),
  );
