import { formatIssues } from "src/utils/internal/formatIssues";
import { expect, test } from "vitest";

test("says where and what", () => {
  expect(
    formatIssues([
      { message: "Expected a number", path: ["price", { key: 0 }] },
      { message: "Expected an object" },
      { message: "Expected more", path: [] },
      { message: "A symbol", path: [Symbol("x")] },
    ]),
  ).toBe(
    "price.0: Expected a number; Expected an object; Expected more; Symbol(x): A symbol",
  );
});

test("a long list of complaints stays short", () => {
  const issues = Array.from({ length: 1_000 }, (_, index) => ({
    message: `wrong ${index} ${"x".repeat(80)}`,
  }));

  const text = formatIssues(issues);

  expect(text).toContain("wrong 4");
  expect(text).not.toContain("wrong 5");
  expect(formatIssues([{ message: "x".repeat(9_000) }])).toHaveLength(500);
});
