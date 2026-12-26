import { bearer, call, dial, pages } from "src/index";
import type { Answer, CallInput, ErrorNames } from "src/index";
import type { Equal } from "src/contracts/equal.fixture";
import { z } from "zod";

const Print = z.object({ id: z.string() });
const url = "https://api.prints.test/v1";

const calls = {
  get: call("GET /prints/:print", { output: Print }),
  find: call("GET /prints/:print/faces/:face_2.json?full=1", {
    input: z.object({
      page: z.number().optional(),
      exact: z.stringbool().default(false),
    }),
    output: Print.nullable(),
    errors: { 404: "not found", 409: "not found", 410: "gone" },
  }),
};

// What a call is given, and what it answers.
true satisfies Equal<CallInput<typeof calls.get>, { print: string }>;
true satisfies Equal<
  CallInput<typeof calls.find>,
  {
    print: string;
    face_2: string;
    page?: number | undefined;
    exact?: string | undefined;
  }
>;
true satisfies Equal<
  Answer<typeof calls.find>["status"],
  "ok" | "not found" | "gone" | "unavailable"
>;
true satisfies Equal<
  Extract<Answer<typeof calls.find>, { status: "ok" }>["data"],
  { id: string } | null
>;

// @ts-expect-error a path starts with a slash
call("GET prints", { output: Print });

// @ts-expect-error nobody can read an answer without a schema
call("GET /prints", {});

call("GET /prints/:print", {
  // @ts-expect-error a name in the path is not a field of the input as well
  input: z.object({ print: z.string() }),
  output: Print,
});

call("GET /prints", {
  // @ts-expect-error an object has no one way to stand in an address
  input: z.object({ made: z.object({ after: z.string() }) }),
  output: Print,
});

call("GET /prints", {
  // @ts-expect-error neither has a list of them
  input: z.object({ made: z.array(z.object({ after: z.string() })) }),
  output: Print,
});

call("GET /prints", {
  // @ts-expect-error bytes only look like a list of numbers
  input: z.object({ states: z.instanceof(Uint8Array) }),
  output: Print,
});

declare const isDeep: boolean;

call(isDeep ? "GET /prints" : "POST /prints", {
  // @ts-expect-error one of the two would always refuse it
  input: z.object({ made: z.object({ after: z.string() }) }),
  output: Print,
});

call("POST /prints", {
  body: "form",
  // @ts-expect-error a number is a name as well
  input: z.object({ 1: z.object({ after: z.string() }) }),
  output: Print,
});

call("POST /prints", {
  body: "form",
  // @ts-expect-error a form is as flat as an address
  input: z.object({ address: z.object({ city: z.string() }) }),
  output: Print,
});

call("GET /prints", {
  // @ts-expect-error a GET sends no body at all
  body: "form",
  output: Print,
});

// JSON is what every other body is.
// @ts-expect-error so nobody has to say it
call("POST /prints", { body: "json", output: Print });

// A parcel has a length, and is no list.
const Parcel = z.object({ length: z.number(), to: z.string() });

call("GET /rates", { input: Parcel, output: Print });
call("POST /parcels/:parcel", { input: Parcel, output: Print });
call("POST /parcels", { body: "form", input: Parcel, output: Print });
call("POST /parcels", {
  // @ts-expect-error a length does not hide the set beside it
  input: Parcel.transform(({ to }) => ({ length: 30, labels: new Set([to]) })),
  output: Print,
});

// What a form and an address can say.
call("GET /prints", {
  input: z.object({ states: z.array(z.string()).readonly().optional() }),
  output: Print,
});
call("POST /prints", {
  body: "form",
  input: z.object({
    amount: z.number(),
    "metadata[job]": z.string(),
    "expand[]": z.array(z.string()).optional(),
  }),
  output: Print,
});
call("POST /prints", {
  body: "form",
  // What the caller gives may be deep, as long as the schema makes it flat.
  input: z
    .object({ address: z.object({ city: z.string() }) })
    .transform(({ address }) => ({ "address[city]": address.city })),
  output: Print,
});

call("GET /prints", {
  // @ts-expect-error neither has null
  input: z.object({ after: z.string().nullable() }),
  output: Print,
});

// @ts-expect-error a body that is no object cannot take the names of the path in
call("POST /prints", { input: z.array(z.string()), output: Print });

// @ts-expect-error a text is no object either
call("POST /prints", { input: z.string(), output: Print });

// JSON has words for a date and for everything that is nested, but not for these.
call("POST /prints", {
  input: z.object({ at: z.date(), to: z.object({ city: z.string() }) }),
  output: Print,
});
call("POST /prints", {
  // What the caller gives may be a set, as long as the schema makes a list of it.
  input: z.object({ tags: z.set(z.string()).transform((tags) => [...tags]) }),
  output: Print,
});
call("POST /prints", {
  // @ts-expect-error a set would arrive as {}
  input: z.object({ tags: z.set(z.string()).optional() }),
  output: Print,
});
call("POST /prints", {
  // @ts-expect-error a field that may be anything does not hide the set beside it
  input: z.object({ extra: z.unknown(), tags: z.set(z.string()) }),
  output: Print,
});
call("POST /prints", {
  // @ts-expect-error so would a file
  input: z.object({ text: z.string(), picture: z.file() }),
  output: Print,
});
call("POST /prints", {
  // @ts-expect-error a bigint cannot be written at all
  input: z.object({ cents: z.bigint() }),
  output: Print,
});

// The whole body may be a list, when the schema makes one of the fields.
const Rows = z.object({ rows: z.array(z.string()) });

call("POST /prints", {
  input: Rows.transform(({ rows }) => rows),
  output: Print,
});
call("POST /prints", {
  input: Rows.transform(({ rows }): [string, number] => ["a", rows.length]),
  output: Print,
});
call("POST /prints", {
  // Nobody says what comes out, so it is looked at when it is sent.
  input: Rows.transform((rows): unknown => rows),
  output: Print,
});
call("POST /prints", {
  // @ts-expect-error a set is no list, and arrives as {}
  input: Rows.transform(({ rows }) => new Set(rows)),
  output: Print,
});

// @ts-expect-error a map has no fields
call("POST /p", { input: z.map(z.string(), z.number()), output: Print });

// @ts-expect-error neither has a date
call("POST /p", { input: z.date(), output: Print });

const Quote = z.object({ quote: z.string() });
const Vague: z.ZodType<{ quote: string }> = Quote;
const Exact: z.ZodType<{ quote: string }, { quote: string }> = Quote;

// @ts-expect-error it may be an object, but this type forgot what it takes
call("POST /prints", { input: Vague, output: Print });
call("POST /prints", { input: Exact, output: Print });

call("GET /prints", {
  // @ts-expect-error an address has fields, and no list
  input: z.object({ after: z.string() }).transform(({ after }) => [after]),
  output: Print,
});
call("GET /prints", {
  // @ts-expect-error nor nothing at all
  input: z
    .object({ all: z.boolean() })
    .transform((): { all: boolean } | null => null),
  output: Print,
});

// @ts-expect-error every call answers "ok" already
call("GET /prints", { output: Print, errors: { 404: "ok" } });

// TypeScript makes a text of a number that is quoted, spread or left over.
const common: { 404: "not found"; 409: "taken" } = {
  404: "not found",
  409: "taken",
};

const { 409: _taken, ...rest } = common;

const many = {
  quoted: call("GET /prints", { output: Print, errors: { "404": "gone" } }),
  spread: call("GET /prints", {
    output: Print,
    errors: { ...common, 402: "no money" },
  }),
  left: call("GET /prints", { output: Print, errors: rest }),
};

type NameOf<Status> = Exclude<Status, "ok" | "unavailable">;

true satisfies Equal<NameOf<Answer<typeof many.quoted>["status"]>, "gone">;
true satisfies Equal<
  NameOf<Answer<typeof many.spread>["status"]>,
  "not found" | "taken" | "no money"
>;
true satisfies Equal<NameOf<Answer<typeof many.left>["status"]>, "not found">;

// @ts-expect-error a status is a number, and nobody ever answers "4xx"
call("GET /prints", { output: Print, errors: { "4xx": "their mistake" } });

// @ts-expect-error nor a name
call("GET /prints", { output: Print, errors: { notFound: "not found" } });

// A name may come with data, as the schema gives them.
const Missing = z.object({
  missing: z.string().transform((cents) => Number.parseInt(cents, 10)),
});

const refusing = call("POST /prints", {
  output: Print,
  errors: {
    400: "wrong address",
    402: { name: "no money", data: Missing },
    // One name at two statuses is one answer or the other.
    409: { name: "taken", data: z.object({ by: z.string() }) },
    423: { name: "taken", data: z.object({ until: z.string() }) },
  },
});

type Refused = Exclude<
  Answer<typeof refusing>,
  { status: "ok" } | { status: "unavailable" }
>;

true satisfies Equal<
  Refused,
  | { status: "wrong address" }
  | { status: "no money"; data: { missing: number } }
  | { status: "taken"; data: { by: string } }
  | { status: "taken"; data: { until: string } }
>;

call("POST /prints", {
  output: Print,
  // @ts-expect-error a name without data is a text
  errors: { 402: { name: "no money" } },
});

call("POST /prints", {
  output: Print,
  // @ts-expect-error nobody can check data without a schema
  errors: { 402: { name: "no money", data: { missing: 0 } } },
});

call("POST /prints", {
  output: Print,
  // @ts-expect-error every call answers "unavailable" already
  errors: { 503: { name: "unavailable", data: Missing } },
});

call("POST /prints", {
  output: Print,
  // @ts-expect-error nobody would read the headers of a refusal
  errors: { 402: { name: "no money", data: Missing, headers: Missing } },
});

// What stands in the headers comes along where somebody described it.
const upload = call("POST /uploads", {
  output: z.null(),
  headers: z.object({
    location: z.string(),
    "x-parts": z.string().transform((text) => Number.parseInt(text, 10)),
  }),
});

true satisfies Equal<
  Extract<Answer<typeof upload>, { status: "ok" }>,
  {
    status: "ok";
    data: null;
    headers: { location: string; "x-parts": number };
  }
>;

call("POST /uploads", {
  output: z.null(),
  // @ts-expect-error fetch gives every name in lower case
  headers: z.object({ Location: z.string() }),
});

call("POST /uploads", {
  output: z.null(),
  // @ts-expect-error what comes is a text
  headers: z.object({ "x-parts": z.number() }),
});

call("POST /uploads", {
  output: z.null(),
  // @ts-expect-error a header has a name
  headers: z.string(),
});

call("POST /uploads", {
  output: z.null(),
  // @ts-expect-error nor are they a list
  headers: z.array(z.string()),
});

call("POST /uploads", {
  output: z.null(),
  // @ts-expect-error this describes none
  headers: z.object({}),
});

call("POST /uploads", {
  output: z.null(),
  // @ts-expect-error the second shape would never come
  headers: z.union([
    z.object({ location: z.string() }),
    z.object({ Location: z.string() }),
  ]),
});

// What a schema makes of a text is its own business, and it may take any name.
call("POST /uploads", {
  output: z.null(),
  headers: z.union([
    z.object({ location: z.string() }),
    z.object({ "x-location": z.string() }),
  ]),
});
call("POST /uploads", {
  output: z.null(),
  headers: z.object({
    "x-parts": z.coerce.number(),
    "x-state": z.enum(["open", "closed"]).optional(),
  }),
});
call("POST /uploads", {
  output: z.null(),
  headers: z.record(z.string(), z.string()),
});

const vagueName: string = "no money";

call("POST /prints", {
  output: Print,
  // @ts-expect-error nobody knows this name, so nobody could handle it
  errors: { 402: { name: vagueName, data: Missing } },
});

const widened: ErrorNames = { 404: "not found" };

// @ts-expect-error nobody knows which names there are
call("GET /prints", { output: Print, errors: widened });

// @ts-expect-error a key is required or not there
call("POST /prints", { output: Print, key: "optional" });

// A field may be missing in the address, and a date is text once the schema wrote it down.
call("GET /prints", {
  input: z.object({
    since: z.date().transform((date) => date.toISOString()),
    state: z.string().optional(),
  }),
  output: Print,
});

const Page = z.object({ next: z.string().nullable(), total: z.number() });

pages(call("GET /prints", { output: Page }), ({ next }) => next);

pages(
  // @ts-expect-error a page that is asked for with a body has no address of its own
  call("POST /prints/search", { output: Page }),
  () => null,
);

// @ts-expect-error the next page is an address
pages(call("GET /prints", { output: Page }), ({ total }) => total);

// @ts-expect-error the address of this page is no text yet
pages(call("GET /prints", { output: Page }), (_page, _headers, here) => here);

// @ts-expect-error a page has the fields of its schema
pages(call("GET /prints", { output: Page }), (page) => page.after);

const once = pages(call("GET /prints", { output: Page }), () => null);

// @ts-expect-error a list has its pages already
pages(once, () => null);

// @ts-expect-error somebody has to be called
dial({ calls });

// @ts-expect-error a minute is "1m"
dial({ url, calls, limit: { times: 100, per: "1 minute" } });

// @ts-expect-error a week is "7d"
dial({ url: "https://api.prints.test", timeout: "1w", calls: {} });

// @ts-expect-error a number does not say seconds or milliseconds
dial({ url, calls, timeout: 10 });

// @ts-expect-error a call is made with call()
dial({ url, calls: { get: "GET /prints" } });

const env: { PRINTS_SECRET?: string } = {};

// @ts-expect-error a secret that may be missing is noticed here, and not at their door
bearer(env.PRINTS_SECRET);
