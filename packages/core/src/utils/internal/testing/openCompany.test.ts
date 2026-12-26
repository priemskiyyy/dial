import type { Books } from "src/types/internal/Books";
import { createWorld } from "src/utils/internal/testing/createWorld";
import { openCompany } from "src/utils/internal/testing/openCompany";
import { readChances } from "src/utils/internal/testing/readChances";
import { expect, test } from "vitest";

test("whatever no call has sent is a problem, and gets no answer", async () => {
  const books: Books = { sent: [], done: [], problems: [], heard: [] };

  const company = openCompany({
    world: createWorld({}, books.done),
    chances: readChances(undefined),
    seed: "dial",
    keyHeader: "idempotency-key",
    books,
  });

  await expect(
    company.respond(new Request("https://api.prints.test/x?y=1")),
  ).rejects.toThrow("no call has sent");

  expect(books.sent).toEqual([]);
  expect(books.problems).toEqual([
    { message: "Something came that no call has sent: GET /x?y=1" },
  ]);
});
