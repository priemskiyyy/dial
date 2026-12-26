import { call, dial, DialError, pages } from "src/index";
import type { DialOptions } from "src/index";
import { attack, fake, stress } from "src/testing";
import type { FakeAnswers } from "src/testing";
import { catchError } from "src/utils/catchError.fixture";
import { collect } from "src/utils/collect.fixture";
import { json } from "src/utils/json.fixture";
import { expect, test } from "vitest";
import { z } from "zod";

const calls = {
  open: call("POST /uploads", {
    input: z.object({ name: z.string() }),
    output: z.null(),
    headers: z.object({
      location: z.url(),
      "x-parts": z
        .string()
        .transform((text) => Number.parseInt(text, 10))
        .optional(),
    }),
    errors: { 412: "already there" },
  }),
  list: pages(
    call("GET /uploads", {
      output: z.object({ next: z.string().nullable() }),
      headers: z.object({ "x-total": z.string() }),
    }),
    ({ next }) => next,
  ),
  cookies: call("GET /cookies", {
    output: z.null(),
    headers: z.object({ "set-cookie": z.string() }),
  }),
};

const openUploads = (options: Partial<DialOptions> = {}) =>
  dial({ url: "https://files.test", ...options, calls });

const answerWith = (answer: () => Response) =>
  openUploads({ fetch: async () => answer() });

const location = "https://files.test/uploads/1";

test("an answer has the headers that somebody described, and no others", async () => {
  const api = answerWith(
    () =>
      new Response(null, { headers: { Location: location, "X-Parts": "3" } }),
  );

  expect(await api.open({ name: "a" })).toEqual({
    status: "ok",
    data: null,
    headers: { location, "x-parts": 3 },
  });
});

test("a header that never came is thrown, and the message says that it was one", async () => {
  const api = answerWith(() => new Response(null, { status: 201 }));
  const error = await catchError(api.open({ name: "a" }));

  expect(error).toBeInstanceOf(DialError);
  expect(error).toMatchObject({
    because: "changed",
    message:
      "files.test: open answered with headers in another shape: location: Invalid input: expected string, received undefined",
  });
});

test("another answer has no headers", async () => {
  const api = answerWith(
    () => new Response(null, { status: 412, headers: { location } }),
  );

  expect(await api.open({ name: "a" })).toEqual({ status: "already there" });
});

test("a header that comes twice is one text", async () => {
  const headers = new Headers();

  headers.append("set-cookie", "a=1");
  headers.append("set-cookie", "b=2");

  const api = answerWith(() => new Response(null, { headers }));

  expect(await api.cookies()).toMatchObject({
    headers: { "set-cookie": "a=1, b=2" },
  });
});

test("a list has them as well, and all of its pages are only the data", async () => {
  const api = answerWith(() =>
    json({ next: null }, 200, { "x-total": "7", "x-other": "1" }),
  );

  expect(await api.list()).toEqual({
    status: "ok",
    data: { next: null },
    headers: { "x-total": "7" },
  });
  expect(await collect(api.list.all())).toEqual([{ next: null }]);
});

test("a fake says the headers as the company would send them", async () => {
  const { api } = fake(openUploads(), {
    open: ({ name }) => ({
      status: "ok",
      data: null,
      headers: { location: `https://files.test/${name}`, "x-parts": "2" },
    }),
  });

  expect(await api.open({ name: "a" })).toEqual({
    status: "ok",
    data: null,
    headers: { location: "https://files.test/a", "x-parts": 2 },
  });
});

test("a fake cannot forget a header that the call describes", async () => {
  const { api } = fake(openUploads(), {
    // @ts-expect-error the data alone are not everything here
    open: () => null,
    // @ts-expect-error nor is an answer without them
    list: () => ({ status: "ok", data: { next: null } }),
  });

  for (const asked of [api.open({ name: "a" }), api.list()]) {
    expect((await catchError(asked)).message).toMatch(
      /never could: in its headers, (?:location|x-total): Invalid input/,
    );
  }
});

const answers = (): FakeAnswers<typeof calls> => ({
  open: () => ({
    status: "ok",
    data: null,
    headers: { location, "x-parts": "3" },
  }),
});

const opened = {
  status: "ok",
  data: null,
  headers: { location, "x-parts": 3 },
};

test("attack and stress have them too", async () => {
  const told: unknown[] = [];

  await attack(openUploads(), {
    troubles: 0,
    answers,
    act: (api) => api.open({ name: "a" }),
    check: ({ result }) => {
      told.push(result);
    },
  });

  const { problems } = await stress(openUploads(), {
    answers,
    troubles: { broken: 0, offline: 0, "too busy": 0, "too slow": 0 },
    times: 3,
    act: (api) => api.open({ name: "a" }),
    check: ({ results }) => {
      told.push(...results);
    },
  }).run();

  expect(problems).toEqual([]);
  expect(told).toEqual([opened, opened, opened, opened]);
});

test("a schema that takes only the headers that it knows is found out by a fake", async () => {
  const { open } = fake(
    dial({
      url: "https://files.test",
      calls: {
        open: call("POST /uploads", {
          output: z.null(),
          headers: z.strictObject({ location: z.string() }),
        }),
      },
    }),
    { open: () => ({ status: "ok", data: null, headers: { location } }) },
  ).api;

  await expect(open()).rejects.toThrow('Unrecognized key: "content-type"');
});
