import { inspect } from "node:util";
import { catchError } from "src/utils/catchError.fixture";
import { parseUrl } from "src/utils/internal/parseUrl";
import { expect, test } from "vitest";

test.each([
  ["https://api.prints.test", "https://api.prints.test"],
  ["https://api.prints.test/", "https://api.prints.test"],
  ["https://API.prints.test:443/v1//", "https://api.prints.test/v1"],
  ["http://localhost:3000/v1", "http://localhost:3000/v1"],
])("%s", (url, base) => {
  expect(parseUrl(url)).toBe(base);
});

test.each([
  ["api.prints.test", "is no URL"],
  ["ftp://prints.test", "ftp: is not a line"],
  ["https://api.prints.test/?version=1", "has a `?` or a `#`"],
  ["https://api.prints.test/#prints", "has a `?` or a `#`"],
])("%s is refused", (url, reason) => {
  expect(() => parseUrl(url)).toThrow(reason);
});

test.each([
  "https://me:hunter2@x.test",
  "https://hunter2@x.test",
  "https://x.test/v1?key=hunter2",
  "https://x.test/v1#hunter2",
  // Node writes the whole address into its own error.
  "https://me:hunter2@x test/v1",
])("a secret in the address is refused, and not printed: %s", async (url) => {
  const open = async () => parseUrl(url);
  const error = await catchError(open());

  expect(inspect(error)).toContain("dial: the address");
  expect(inspect(error)).not.toContain("hunter2");
});
