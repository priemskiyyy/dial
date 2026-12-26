import { match } from "ts-pattern";
import { call, dial, DialError } from "src/index";
import type { Unavailable } from "src/index";
import type { Equal } from "src/contracts/equal.fixture";
import { prints } from "src/utils/prints.fixture";
import { z } from "zod";

const quote = { text: "x" };
const address = { street: "s", city: "c" };

const api = dial({
  url: "https://api.prints.test/v1",
  calls: {
    // Written right here, where TypeScript would fill in what is left out with "any status".
    ping: call("GET /ping", { output: z.null() }),
    pay: call("POST /pay", { output: z.null(), key: "required" }),
    // A colon behind a letter names nothing.
    send: call("POST /projects/:project/messages:send", { output: z.null() }),
    ask: call("POST /models/:model:generate", { output: z.null() }),
    at: call("GET /forecast/:lat,:lng", { output: z.null() }),
    search: call("GET /search", {
      input: z.object({ text: z.string().optional() }),
      output: z.array(z.string()),
    }),
  },
});

// What may be left out, and a signal.
const pinged = await api.ping();

await api.ping({}, { signal: AbortSignal.timeout(1) });
await api.search();
await api.search({ text: "x" });
await api.pay(undefined, { key: "job-1" });
await api.pay({}, { key: "job-1" });
await api.send({ project: "1" });
await api.ask({ model: "x" });
await api.at({ lat: "1", lng: "2" });

true satisfies Equal<typeof pinged, { status: "ok"; data: null } | Unavailable>;

// Whoever has the token may be away, and then so is the call.
dial({
  url: "https://api.prints.test/v1",
  auth: async (headers) => {
    const token = await api.ping();

    if (token.status !== "ok") {
      return token;
    }

    headers.set("x-api-key", "s");

    return undefined;
  },
  calls: {},
});

// @ts-expect-error an answer that has a token has to be read
dial({ url: "https://x.test", auth: async () => api.ping(), calls: {} });

for await (const page of prints.prints.list.all({ state: "SENT" })) {
  true satisfies Equal<typeof page.next, string | null>;
}

// Every answer has to be handled.
match(await prints.prints.order({ quote, address }, { key: "job-1" }))
  .with({ status: "ok" }, ({ data }) => data.id)
  .with({ status: "no money" }, () => "our account is empty")
  .with({ status: "wrong address" }, () => "somebody has to look at it")
  .with({ status: "unavailable" }, ({ again }) => again.in)
  .exhaustive();

match(pinged)
  // @ts-expect-error a call that names no errors has none
  .with({ status: "not found" }, () => 1)
  .otherwise(() => 2);

// @ts-expect-error the data is there when somebody looked at the status
pinged.data;

// @ts-expect-error a key where nobody looks at it promises what it does not do
await api.ping({}, { key: "job-1" });

// @ts-expect-error a key is a text, and a missing one is a second order
await api.pay({}, { key: undefined });

// @ts-expect-error a key is not optional because the input is
await api.pay();

// @ts-expect-error a name in the path is a text
await prints.prints.get({ print: 1 });

// @ts-expect-error a field that nobody described
await prints.prints.get({ print: "1", state: "SENT" });

// @ts-expect-error a call without an input has no field
await api.ping({ text: "x" });

// @ts-expect-error a colon behind a letter is no name
await api.send({ project: "1", send: "x" });

// @ts-expect-error the second name of a part is a name
await api.at({ lat: "1" });

// @ts-expect-error a state that they do not know
await prints.prints.list({ state: "LOST" });

// @ts-expect-error an option that is misspelled does nothing
await api.ping({}, { singal: AbortSignal.timeout(1) });

// @ts-expect-error a call that is not there
prints.prints.cancel({ print: "1" });

const error = new DialError("refused", "...");

// @ts-expect-error a reason that no error has
error.because === "offline";
