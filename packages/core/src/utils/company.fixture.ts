import { bearer, call, dial, pages } from "src/index";
import type { DialOptions } from "src/index";
import { z } from "zod";

type Asked = {
  url: string;
  headers: Headers;
  method: string | undefined;
  body: string | undefined;
};

const calls = {
  a: {
    get: call("GET /a/:one/b/:two", {
      output: z.object({ n: z.number() }),
      errors: { 404: "not found" },
    }),
    add: call("POST /a", {
      input: z.object({ n: z.number() }),
      output: z.object({ n: z.number() }),
    }),
    pay: call("POST /pay", {
      input: z.object({ n: z.number() }),
      output: z.object({ n: z.number() }),
      key: "required",
    }),
    list: pages(
      call("GET /a", {
        output: z.object({ n: z.number(), next: z.string().nullable() }),
      }),
      ({ next }) => next,
    ),
  },
};

const readBody = async (body: RequestInit["body"]) => {
  if (body === undefined) {
    return undefined;
  }

  return new Response(body).text();
};

/** A company that gives these answers, one after the other, and writes down what it was asked. */
export const createCompany = (
  answers: (Response | Error)[],
  options: Partial<DialOptions> = {},
) => {
  const asked: Asked[] = [];
  const slept: number[] = [];

  const api = dial({
    url: "https://x.test",
    auth: bearer("s"),
    sleep: async (milliseconds) => {
      slept.push(milliseconds);
    },
    fetch: async (url, { headers, method, body }) => {
      asked.push({
        url,
        headers: new Headers(headers),
        method,
        body: await readBody(body),
      });

      const answer = answers.shift();

      if (answer === undefined) {
        throw new Error(
          "The company was asked more often than it has answers.",
        );
      }

      if (answer instanceof Error) {
        throw answer;
      }

      return answer;
    },
    ...options,
    calls,
  });

  return { api, asked, slept };
};
