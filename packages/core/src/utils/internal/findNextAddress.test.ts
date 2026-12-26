import { DialError } from "src/utils/DialError";
import { findNextAddress } from "src/utils/internal/findNextAddress";
import { expect, test } from "vitest";

const before = "https://api.prints.test/v1/prints?page=0";
const from = "https://api.prints.test/v1/prints?page=1";

const find = (next: string) =>
  findNextAddress("prints.list", next, from, new Set([from, before]));

test.each([
  ["?page=2", "https://api.prints.test/v1/prints?page=2"],
  ["/v2/prints", "https://api.prints.test/v2/prints"],
  [
    "https://api.prints.test/v1/prints?page=2",
    "https://api.prints.test/v1/prints?page=2",
  ],
  ["https://api.prints.test:443/x", "https://api.prints.test/x"],
])("%s", (next, address) => {
  expect(find(next)).toBe(address);
});

test.each([
  ["https://prints.test/v1/prints?page=2", "The secret does not go there"],
  ["//evil.test/v1/prints?page=2", "The secret does not go there"],
  ["http://api.prints.test/v1/prints?page=2", "The secret does not go there"],
  ["https://api.prints.test:8443/x", "The secret does not go there"],
  ["\\\\evil.test/x", "The secret does not go there"],
  ["data:text/plain,x", "The secret does not go there"],
  ["https://me:pw@api.prints.test/x", "a secret of its own"],
  ["https://me@api.prints.test/x", "a secret of its own"],
  ["https://:pw@api.prints.test/x", "a secret of its own"],
  ["https://", "is no address"],
  ["", "That would never end"],
  ["?page=1", "That would never end"],
  ["?page=1#2", "That would never end"],
  ["#page=2", "That would never end"],
  ["?page=0", "That would never end"],
])("%s is refused", (next, reason) => {
  expect(() => find(next)).toThrow(DialError);
  expect(() => find(next)).toThrow(reason);
});

test("a page that comes again is counted, the first one as page 1", () => {
  expect(() => find("?page=0")).toThrow("its page 3 is one that it gave");
});

test("whatever stands in the address of a page is not in the message", () => {
  const anna = "https://api.prints.test/v1/prints?email=anna%40example.com";

  for (const next of [anna, "https://anna@example.com:x"]) {
    expect(() =>
      findNextAddress("prints.list", next, anna, new Set([from, anna])),
    ).toThrow(/^(?!.*anna).*prints\.list/);
  }
});
