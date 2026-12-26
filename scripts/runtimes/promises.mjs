import assert from "node:assert/strict";
import { z } from "zod";
import {
  bearer,
  call,
  dial,
  DialError,
  pages,
} from "../../packages/core/dist/index.js";
import { attack, fake, stress } from "../../packages/core/dist/testing.js";

// What Dial promises, over a real socket. Plain JavaScript, so that Node, Bun, Deno and Workers all run it as it is. scripts/verify-runtimes.mjs starts it.

const output = z.object({ n: z.number() });
const input = z.object({ text: z.string() });

const errors = {
  402: { name: "no money", data: output },
  404: "not found",
};

const page = z.object({ n: z.number(), next: z.string().nullable() });
const next = (one) => one.next;

const settle = async (asking) => {
  try {
    return await asking;
  } catch (error) {
    if (error instanceof DialError) {
      return error.because;
    }

    return error;
  }
};

const readAll = async (list) => {
  const numbers = [];

  for await (const { n } of list) {
    numbers.push(n);
  }

  return numbers;
};

const ok = { status: "ok", data: { n: 5 } };

const isAway = (because, time = "1m") => ({
  status: "unavailable",
  because,
  again: { in: time },
});

const createPromises = ({ company, readHeard, forget }) => {
  const countRequests = async () => {
    const { length } = await readHeard();

    return length;
  };

  const api = dial({
    url: company,
    auth: bearer("secret"),
    timeout: "400ms",
    calls: {
      read: call("GET /:what", { output, errors }),
      upload: call("POST /upload", {
        output: z.null(),
        headers: z.object({ location: z.string() }),
      }),
      ping: call("DELETE /nothing", { output: z.null() }),
      list: pages(call("GET /list", { output: page }), next),
      leak: pages(call("GET /list-of-a-thief", { output: page }), next),
      note: call("POST /:what", { input, output }),
      pay: call("POST /:what", { input, output, key: "required" }),
    },
  });

  return {
    "a good answer, and the secret goes along": async () => {
      assert.deepEqual(await api.read({ what: "ok" }), ok);

      const [first] = await readHeard();

      assert.equal(first.secret, "Bearer secret");
    },
    "an answer without a body": async () => {
      assert.deepEqual(await api.ping(), { status: "ok", data: null });
    },
    "a status with a name": async () => {
      assert.deepEqual(await api.read({ what: "none" }), {
        status: "not found",
      });
    },
    "a status with a name and data": async () => {
      assert.deepEqual(await api.read({ what: "poor" }), {
        status: "no money",
        data: { n: 7 },
      });
    },
    "the headers of an answer": async () => {
      assert.deepEqual(await api.upload(), {
        status: "ok",
        data: null,
        headers: { location: "/upload/1" },
      });
    },
    "what nobody can act on is thrown": async () => {
      for (const [what, because] of [
        ["wrong-secret", "refused"],
        ["for-people", "changed"],
        ["teapot", "unexpected"],
        ["moved", "unexpected"],
      ]) {
        assert.equal(await settle(api.read({ what })), because);
      }

      assert.equal(await countRequests(), 4);
    },
    "a read is tried again": async () => {
      for (const [what, because] of [
        ["broken", "broken"],
        ["silent", "too slow"],
        ["cut", "offline"],
        ["cut-in-the-middle", "offline"],
      ]) {
        await forget();
        assert.deepEqual(await api.read({ what }), isAway(because));
        // A runtime may ask once more by itself, which changes nothing for a read.
        assert(
          (await countRequests()) >= 3,
          `${what} was asked ${await countRequests()} times`,
        );
      }
    },
    "a company that is busy is asked later, or not at all": async () => {
      const begun = performance.now();

      assert.deepEqual(await api.read({ what: "busy-once" }), ok);
      assert(performance.now() - begun >= 990);
      assert.deepEqual(
        await api.read({ what: "busy-for-long" }),
        isAway("too busy", "3600s"),
      );
      assert.equal(await countRequests(), 3);
    },
    "a write without a key arrives once, whatever happens": async () => {
      const texts = [];

      for (const what of ["broken", "silent", "cut", "other-server"]) {
        // On a line that was used before, as Deno asks again only there.
        await api.read({ what: "ok" });
        await settle(api.note({ what, text: `ü€ ${what}` }));
        texts.push(`{"text":"ü€ ${what}"}`);
      }

      const heard = await readHeard();

      assert.deepEqual(
        heard.filter(({ method }) => method === "POST").map(({ body }) => body),
        texts,
      );
    },
    "a write with a key is asked again with the same one": async () => {
      await api.read({ what: "ok" });

      const given = { what: "cut-once", text: "Hi" };

      assert.deepEqual(await api.pay(given, { key: "job-1" }), ok);

      const heard = await readHeard();
      const all = heard.filter(({ method }) => method === "POST");

      assert(all.length >= 2);
      assert(all.every(({ key }) => key === "job-1"));
      assert(all.every(({ body }) => body === '{"text":"Hi"}'));
    },
    "pages, but none of a stranger": async () => {
      assert.deepEqual(await readAll(api.list.all()), [1, 2]);
      assert.equal(await settle(readAll(api.leak.all())), "unexpected");
    },
    "whoever gives up is told why, at once": async () => {
      const reason = new Error("the user left");
      const stop = new AbortController();
      const begun = performance.now();

      setTimeout(() => stop.abort(reason), 50);
      assert.equal(
        await settle(api.read({ what: "silent" }, { signal: stop.signal })),
        reason,
      );
      assert(performance.now() - begun < 300);
    },
    "no message holds the secret": async () => {
      const careless = dial({
        url: company,
        auth: (headers) => headers.set("x-key", "sec\nret"),
        calls: { read: call("GET /ok", { output }) },
      });

      const { message } = await settle(careless.read());

      assert.match(message, /auth wrote something/);
      assert.doesNotMatch(message, /ret/);
    },
    "the limit": async () => {
      const starts = [];

      const slow = dial({
        url: company,
        limit: { times: 2, per: "300ms" },
        fetch: async (address, request) => {
          starts.push(performance.now());

          return fetch(address, request);
        },
        calls: { read: call("GET /ok", { output }) },
      });

      await Promise.all(Array.from({ length: 5 }, () => slow.read()));

      for (const [index, start] of starts.slice(2).entries()) {
        // A timer may ring a moment early.
        assert(start - starts[index] > 295, starts.join(", "));
      }
    },
    "fake, attack and stress": async () => {
      const answers = { pay: () => ({ n: 5 }) };
      const given = { what: "ok", text: "Hi" };
      const { api: faked, sent } = fake(api, answers);

      assert.deepEqual(await faked.pay(given, { key: "job-1" }), ok);
      assert.equal(sent.length, 1);

      const { stories } = await attack(api, {
        answers: () => answers,
        act: (one) => one.pay(given, { key: "job-1" }),
        check: ({ done }) => assert(done.length < 2),
      });

      assert.equal(stories, 9);

      const report = await stress(api, {
        answers: () => answers,
        act: (one, run) => one.pay(given, { key: `job-${run}` }),
        // What is too slow depends on how busy this machine is, and everything else on the seed.
        troubles: { "too slow": 0 },
        times: 200,
        atOnce: 50,
        client: { timeout: "10s" },
      }).run();

      assert.deepEqual(
        [report.problems, report.requests, report.done],
        [[], 225, 200],
      );
      assert.equal(await countRequests(), 0);
    },
  };
};

/** Keeps them one after the other, and says how many there are. Throws every one that is broken. */
export const keepPromises = async ({ company, notebook }) => {
  const read = async (method) => {
    const response = await fetch(notebook, { method });

    return response.json();
  };

  const readHeard = async () => {
    const { heard } = await read("GET");

    return heard;
  };

  const forget = () => read("DELETE");
  const promises = createPromises({ company, readHeard, forget });
  const broken = [];

  for (const [name, keep] of Object.entries(promises)) {
    await forget();

    try {
      await keep();

      const { strangers } = await read("GET");

      assert.deepEqual(strangers, [], "a stranger heard of it");
    } catch (error) {
      broken.push(new Error(name, { cause: error }));
    }
  }

  if (broken.length > 0) {
    throw new AggregateError(broken, `${broken.length} promises are broken`);
  }

  return Object.keys(promises).length;
};
