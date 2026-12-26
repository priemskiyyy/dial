import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { call, dial, pages } from "@priemskiyyy/dial";
import { stress } from "@priemskiyyy/dial/testing";
import { connectOverSocket } from "src/utils/connectOverSocket";
import { createIo } from "src/utils/createIo";
import { formatReport } from "src/utils/formatReport";
import { runCli } from "src/utils/runCli";
import { watchSilence } from "src/utils/watchSilence";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { z } from "zod";

const prints = dial({
  url: "https://api.prints.test/v1",
  limit: { times: 100, per: "1m" },
  calls: {
    prints: {
      get: call("GET /prints/:print", {
        output: z.object({ id: z.string() }),
        errors: { 404: "not found" },
      }),
    },
    order: call("POST /prints", {
      input: z.object({ text: z.string() }),
      output: z.object({ id: z.string() }),
      errors: { 402: "no money" },
      key: "required",
    }),
  },
});

const plan = stress(prints, {
  answers: () => ({ prints: { get: () => ({ status: "not found" }) } }),
  troubles: { broken: 0, "too busy": 0, "too slow": 0, offline: 0 },
  client: { limit: undefined },
  times: 3,
  act: async (api) => api.prints.get({ print: "1" }),
});

const wrong = stress(prints, {
  answers: () => ({}),
  times: 2,
  act: () => {
    throw new Error("first line\nsecond line");
  },
});

const forgetful = stress(prints, {
  answers: () => ({}),
  times: 3,
  act: () => {
    failed.push(new Error("nobody awaits"));
  },
});

const late = stress(prints, {
  answers: () => ({}),
  times: 1,
  act: () => {},
  check: () => {
    // As Node does with a promise that failed.
    setImmediate(() => failed.push(new Error("lost in the last run")));
  },
});

const files: { [file: string]: unknown } = {
  "late.ts": { default: late },
  "forgetful.ts": { default: forgetful },
  "plan.ts": { default: plan },
  "wrong.ts": { default: wrong },
  "empty.ts": {},
  "other.ts": { default: { run: "fast" } },
};

const failed: unknown[] = [];

afterEach(() => {
  failed.length = 0;
  vi.useRealTimers();
});

const run = async (...given: string[]) => {
  const out: string[] = [];
  const err: string[] = [];

  const code = await runCli(given, {
    out: (text) => {
      out.push(text);
    },
    err: (text) => {
      err.push(text);
    },
    failed,
    load: async (file) => {
      if (!Object.hasOwn(files, file)) {
        throw new Error(`Cannot find module '${file}'`);
      }

      return files[file];
    },
  });

  return { code, out: out.join("\n"), err: err.join("\n") };
};

test("a stress without a problem exits with 0", async () => {
  const { code, out, err } = await run("plan.ts");

  expect({ code, err }).toEqual({ code: 0, err: "" });
  expect(out).toMatch(
    /^3 runs, 10 at once, with the seed "dial", in \d+\.\d s\.\n{2} {2}prints\.get {2}not found 3\n{2}3 calls became 3 requests\. Half of the calls took \d+ ms at most, 95 of 100 took \d+ ms, and the longest \d+ ms\.\nThe company did 0 things\.\n{2}No problem was found\.$/,
  );
});

test("tells what happened to each call, and what nobody heard of", () => {
  const text = formatReport({
    problems: [],
    answers: {
      "prints.get": { ok: 1_990, "not found": 10 },
      order: { offline: 12, ok: 988 },
    },
    calls: 3_000,
    requests: 3_456,
    done: 2_980,
    unheard: 1,
    waited: { half: 3, most: 1_204, longest: 5_012 },
    took: 14_249,
    times: 1_000,
    atOnce: 50,
    seed: "monday",
  });

  expect(text).toBe(`1,000 runs, 50 at once, with the seed "monday", in 14.2 s.

  prints.get  ok 1,990, not found 10
  order       offline 12, ok 988

3,000 calls became 3,456 requests. Half of the calls took 3 ms at most, 95 of 100 took 1,204 ms, and the longest 5,012 ms.
The company did 2,980 things.
1 call ended with "unavailable" though the work was done. Only the same key again finds that out.

No problem was found.`);
});

test("tells which run had a problem", () => {
  const text = formatReport({
    problems: [
      { message: "paid twice\nby two cards", times: 1, run: 1_017 },
      { message: "no letter", times: 1_200, run: 3 },
      { message: "a parcel too many", times: 1 },
    ],
    answers: {},
    calls: 0,
    requests: 0,
    done: 0,
    unheard: 0,
    waited: { half: 0, most: 0, longest: 0 },
    took: 0,
    times: 2_000,
    atOnce: 1,
    seed: "dial",
  });

  expect(text).toContain(`3 problems:

  1 time, in run 1,017  paid twice
                        by two cards
  1,200 times, first in run 3  no letter
  1 time  a parcel too many`);
});

test("over a socket it is the same as in memory", async () => {
  const both = stress(prints, {
    answers: () => ({
      order: ({ text }) => {
        if (text === "print 7") {
          return { status: "no money" };
        }

        return { id: text };
      },
    }),
    // Nothing is too slow here, however busy this machine is.
    troubles: { broken: 0.2, "too busy": 0, offline: 0.2, "too slow": 0 },
    client: { limit: undefined, timeout: "30s" },
    times: 150,
    atOnce: 50,
    act: async (api, run) => {
      const input = { text: `print ${run}` };
      const answer = await api.order(input, { key: `job-${run}` });

      if (answer.status === "ok") {
        expect(answer.data).toEqual({ id: input.text });
      }
    },
    check: ({ sent }) => {
      expect(sent.length).toBeGreaterThan(150);
    },
  });

  const { took: _took, waited: _waited, ...inMemory } = await both.run();

  expect(inMemory.problems).toEqual([]);
  expect(await both.run({ connect: connectOverSocket })).toMatchObject(
    inMemory,
  );
}, 60_000);

test("several companies over sockets are the same as in memory as well", async () => {
  const mail = dial({
    url: "https://mail.test",
    keyHeader: "x-request-id",
    tries: 2,
    calls: {
      send: call("POST /letters", { output: z.null(), key: "required" }),
    },
  });

  const both = stress(
    { prints, mail },
    {
      answers: () => ({
        prints: { order: ({ text }) => ({ id: text }) },
        mail: { send: () => null },
      }),
      troubles: { broken: 0.2, "too busy": 0, offline: 0.2, "too slow": 0 },
      client: { limit: undefined, timeout: "30s" },
      times: 100,
      atOnce: 50,
      act: async (apis, run) => {
        const key = `job-${run}`;
        const { status } = await apis.prints.order({ text: key }, { key });

        if (status === "ok") {
          await apis.mail.send({}, { key });
        }
      },
    },
  );

  const { took: _took, waited: _waited, ...inMemory } = await both.run();

  expect(inMemory.problems).toEqual([]);
  expect(Object.keys(inMemory.answers)).toEqual(["prints.order", "mail.send"]);
  expect(await both.run({ connect: connectOverSocket })).toMatchObject(
    inMemory,
  );
}, 60_000);

test("headers that a fake copied from a real answer do not break the line", async () => {
  const lists = dial({
    url: "https://x.test",
    calls: {
      list: pages(call("GET /x", { output: z.number() }), (_page, headers) =>
        headers.get("x-next"),
      ),
    },
  });

  const both = stress(lists, {
    answers: () => ({
      list: (_input, { page }) => ({
        status: "ok",
        data: 1,
        headers: {
          "content-length": "1000",
          "content-encoding": "gzip",
          "x-next": page === null ? "?page=2" : undefined,
        },
      }),
    }),
    troubles: { broken: 0, "too busy": 0, offline: 0, "too slow": 0 },
    client: { timeout: "1s", tries: 1 },
    times: 2,
    act: async (api) => {
      const all = [];

      for await (const page of api.list.all()) {
        all.push(page);
      }

      return all;
    },
    check: ({ results }) => {
      expect(results).toEqual([
        [1, 1],
        [1, 1],
      ]);
    },
  });

  expect((await both.run()).problems).toEqual([]);
  expect((await both.run({ connect: connectOverSocket })).problems).toEqual([]);
});

test("a machine that cannot carry so many lines is not taken for a company that is away", async () => {
  // As when this process may not open one more file.
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("fetch failed", { cause: new Error("EMFILE") });
  });

  try {
    const { code, out, err } = await run("plan.ts");

    expect({ code, out }).toEqual({ code: 2, out: "" });
    expect(err).toContain("This machine could not carry a request");
    expect(err).toContain("EMFILE");
  } finally {
    vi.unstubAllGlobals();
  }
});

test("whoever leaves before it was sent is no trouble of this machine", async () => {
  const { fetch: send, close } = await connectOverSocket(async () =>
    Response.json({}),
  );

  const controller = new AbortController();
  const { signal } = controller;

  const request = { method: "GET", headers: {}, signal };
  const asked = send("https://api.prints.test/v1/prints/1", request);

  controller.abort();

  await expect(asked).rejects.toThrow("aborted");
  await expect(close()).resolves.toBeUndefined();
});

test("whoever is too slow is no trouble of this machine", async () => {
  const slow = stress(prints, {
    answers: () => ({ prints: { get: () => ({ id: "1" }) } }),
    troubles: { broken: 0, "too busy": 0, offline: 0, "too slow": 1 },
    client: { limit: undefined, timeout: "50ms", tries: 1 },
    times: 1,
    act: async (api) => api.prints.get({ print: "1" }),
  });

  const { answers } = await slow.run({ connect: connectOverSocket });

  expect(answers).toEqual({ "prints.get": { "too slow": 1 } });
});

test("the command line comes before the file", async () => {
  const { out } = await run(
    ..."plan.ts --times 1200 --at-once 100 --seed monday".split(" "),
  );

  expect(out).toMatch(/^1,200 runs, 100 at once, with the seed "monday"/);
  expect(out).toContain("not found 1,200");
}, 30_000);

test("a problem exits with 1, and is told once with how often it came", async () => {
  const { code, out } = await run("wrong.ts");

  expect(code).toBe(1);
  expect(out).toContain(
    "1 problem:\n\n  2 times, first in run 1  first line\n                           second line",
  );
  expect(out).not.toContain("requests");
});

test("what failed while nobody waited for it stands in the report", async () => {
  const { code, out } = await run("forgetful.ts");

  expect(code).toBe(1);
  expect(out).toContain(
    "1 problem:\n\n  3 times  Nobody waited for it: nobody awaits",
  );
  expect(out).not.toContain("No problem");
});

test("what failed in the last moment stands in the report as well", async () => {
  const { code, out } = await run("late.ts");

  expect(code).toBe(1);
  expect(out).toContain("1 time  Nobody waited for it: lost in the last run");
});

test("says so when it is quiet for long, and goes on", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  const told: string[] = [];
  const respond = async () => Response.json({ n: 1 });
  const connect = watchSilence(connectOverSocket, (text) => told.push(text));
  const { fetch: send, close } = await connect(respond);

  const ask = async () =>
    send("https://x.test/a", { method: "GET", headers: {} });

  await ask();
  vi.advanceTimersByTime(9_000);
  await ask();
  vi.advanceTimersByTime(9_000);
  expect(told).toEqual([]);

  const asking = ask();

  // Somebody is asked, and may take as long as the timeout lets them.
  vi.advanceTimersByTime(60_000);
  expect(told).toEqual([]);
  await asking;

  vi.advanceTimersByTime(60_000);
  expect(told).toHaveLength(1);
  expect(told[0]).toContain("Nothing was asked for 10 seconds");

  await ask();
  await close();
  vi.advanceTimersByTime(60_000);
  expect(told).toHaveLength(1);
});

test("for a program, it is JSON", async () => {
  const { code, out } = await run("plan.ts", "--json");

  expect(code).toBe(0);
  expect(JSON.parse(out)).toMatchObject({ problems: [], calls: 3 });
});

test.each([["--help"], ["plan.ts", "--help"], ["-h"]])(
  "%s %s explains it",
  async (...given) => {
    const { code, out } = await run(...given);

    expect(code).toBe(0);
    expect(out).toContain("dial-stress <file>");
  },
);

test.each([
  [[], "Which file?"],
  [["--json"], "Which file?"],
  [["a.ts", "b.ts"], "One file at a time."],
  [["plan.ts", "--times", "many"], "--times is a whole number"],
  [["plan.ts", "--at-once", "0"], "--at-once is a whole number"],
  [["plan.ts", "--times", "9".repeat(20)], "to 1,000,000"],
  [["plan.ts", "--fast"], "--fast"],
])("%j is no order, and exits with 2", async (given, problem) => {
  const { code, out, err } = await run(...given);

  expect({ code, out }).toEqual({ code: 2, out: "" });
  expect(err).toContain(problem);
  expect(err).toContain("Usage: dial-stress <file>");
});

test.each([
  ["empty.ts", "empty.ts exports no stress by default."],
  ["other.ts", "other.ts exports no stress by default."],
  ["none.ts", "none.ts could not be loaded."],
  ["none.ts", "Cannot find module 'none.ts'"],
  // Where it happened, as the file may import a hundred others.
  ["none.ts", "runCli.integration.test.ts:"],
])("%s is no stress, and exits with 2", async (file, problem) => {
  const { code, out, err } = await run(file);

  expect({ code, out }).toEqual({ code: 2, out: "" });
  expect(err).toContain(problem);
  // How to type it helps nobody whose file is the problem.
  expect(err).not.toContain("Usage");
});

test("a file that throws anything but an error is told as well", async () => {
  const err: string[] = [];

  const code = await runCli(["odd.ts"], {
    out: () => {},
    err: (text) => {
      err.push(text);
    },
    failed: [],
    load: () => {
      const odd: unknown = "a text";

      throw odd;
    },
  });

  expect(code).toBe(2);
  expect(err).toEqual(["odd.ts could not be loaded.\n\n'a text'"]);
});

test("without a port, it does not begin", async () => {
  const address = vi.spyOn(Server.prototype, "address").mockReturnValue(null);
  const { code, err } = await run("plan.ts");

  address.mockRestore();
  expect(code).toBe(2);
  expect(err).toContain("The server has no port.");
});

let folder = "";

beforeAll(() => {
  folder = mkdtempSync(path.join(tmpdir(), "dial-cli-"));
});

afterAll(() => {
  rmSync(folder, { recursive: true });
});

test("the process itself: its output, and files from where it stands", async () => {
  const out = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const err = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const io = createIo(folder, process);

  writeFileSync(path.join(folder, "one.mjs"), "export default 1;");

  io.out("good");
  io.err("bad");

  expect(out).toHaveBeenCalledWith("good\n");
  expect(err).toHaveBeenCalledWith("bad\n");
  expect(await io.load("one.mjs")).toMatchObject({ default: 1 });
});
