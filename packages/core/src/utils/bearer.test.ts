import { bearer } from "src/index";
import { expect, test } from "vitest";

test("puts the secret into the header, without what an editor left behind it", async () => {
  const headers = new Headers();

  await bearer(" s3cr3t\n")(headers);

  expect([...headers]).toEqual([["authorization", "Bearer s3cr3t"]]);
});

test.each(["", " ", "\n"])("%j is no secret", (secret) => {
  expect(() => bearer(secret)).toThrow("dial: the secret is empty.");
});

test.each(["hunter2\nx: y", "hunter 2", "hünter2", "hunter\u00002"])(
  "%j cannot stand in a header, and is not printed",
  (secret) => {
    expect(() => bearer(secret)).toThrow(/^(?!.*h.nter).*cannot stand/);
  },
);
