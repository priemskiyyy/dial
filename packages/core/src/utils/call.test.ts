import { call, pages } from "src/index";
import { expect, test } from "vitest";
import { z } from "zod";

const output = z.null();

test("says what is missing, so that nobody has to ask twice", () => {
  expect(call("DELETE /prints/:print", { output })).toEqual({
    route: "DELETE /prints/:print",
    input: undefined,
    output,
    errors: {},
    key: undefined,
    next: undefined,
  });
});

test("a route that JavaScript let through is refused", () => {
  for (const route of ["/prints", "get /prints", "GET prints", "HEAD /x"]) {
    // @ts-expect-error none of them is a route
    expect(() => call(route, { output })).toThrow(
      `dial: "${route}" is not a route`,
    );
  }
});

test("a name that every call has already is refused", () => {
  for (const name of ["ok", "unavailable"]) {
    expect(() =>
      // @ts-expect-error nobody could tell the two answers apart
      call("GET /prints", { output, errors: { 404: name } }),
    ).toThrow(`names an error "${name}"`);
  }
});

test("only a GET has pages", () => {
  const next = () => null;

  expect(pages(call("GET /prints", { output }), next)).toMatchObject({ next });
  expect(() =>
    pages(
      // @ts-expect-error the next address would lose the body
      call("POST /prints", { output }),
      next,
    ),
  ).toThrow("POST /prints cannot have pages");
});

test("a call with a key has no pages, as each page is another request", () => {
  expect(() =>
    pages(
      // @ts-expect-error one key would stand for all of them
      call("GET /prints", { output, key: "required" }),
      () => null,
    ),
  ).toThrow("GET /prints cannot have pages and a key");
});

test("a route has no `#`, as nothing behind it is ever sent", () => {
  expect(() => call("GET /prints#all", { output })).toThrow("is not a route");
});
