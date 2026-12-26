import { getMessage } from "src/utils/getMessage";
import { expect, test } from "vitest";

test("says what an error says, and that something else is none", () => {
  expect(getMessage(new TypeError("no"))).toBe("no");
  expect(getMessage("no")).toBe("Something was thrown that is no error.");
});
