import { bearer } from "src/index";
import type { Duration, Unavailable } from "src/index";
import { createCompany } from "src/utils/company.fixture";
import { json } from "src/utils/json.fixture";
import { expect, test } from "vitest";

const unavailable = (
  because: Unavailable["because"],
  again: Duration,
): Unavailable => ({ status: "unavailable", because, again: { in: again } });

const down = () => json({}, 500);
const ab = { one: "1", two: "2" };

const get = (answers: (Response | Error)[]) =>
  createCompany(answers).api.a.get(ab);

test("reads again by itself, and says so when it stays away", async () => {
  const { api, asked } = createCompany([
    down(),
    new TypeError("offline"),
    json({ n: 1 }),
  ]);

  expect(await api.a.get({ one: "x/y", two: "2" })).toEqual({
    status: "ok",
    data: { n: 1 },
  });
  expect(asked[0]?.url).toBe("https://x.test/a/x%2Fy/b/2");
  expect(await get([down(), down(), down()])).toMatchObject({
    status: "unavailable",
    because: "broken",
  });
});

test("never writes twice without a key, and with one it does", async () => {
  const without = createCompany([down(), json({ n: 1 })]);

  expect((await without.api.a.add({ n: 1 })).status).toBe("unavailable");
  expect(without.asked).toHaveLength(1);

  const withKey = createCompany([down(), json({ n: 1 })]);

  expect((await withKey.api.a.pay({ n: 1 }, { key: "job-1" })).status).toBe(
    "ok",
  );
  expect(
    withKey.asked.map(({ headers }) => headers.get("idempotency-key")),
  ).toEqual(["job-1", "job-1"]);
});

test("too busy: waits a little, or says how long", async () => {
  const little = json({}, 429, { "retry-after": "2" });

  expect((await get([little, json({ n: 1 })])).status).toBe("ok");
  expect(await get([json({}, 429, { "retry-after": "60" })])).toEqual({
    status: "unavailable",
    because: "too busy",
    again: { in: "60s" },
  });
});

test("what nobody can act on is thrown: a wrong secret, another shape", async () => {
  await expect(get([json({}, 401)])).rejects.toThrow(
    "does not accept the secret",
  );
  await expect(get([json({ n: "1" })])).rejects.toThrow("another shape");
  expect(await get([json({}, 404)])).toEqual({ status: "not found" });
  expect(() => bearer("")).toThrow("the secret is empty");
});

test("pages", async () => {
  const { api, asked } = createCompany([
    json({ n: 1, next: "/a?after=1" }),
    json({ n: 2, next: null }),
  ]);

  const got: number[] = [];

  for await (const { n } of api.a.list.all()) {
    got.push(n);
  }

  expect(got).toEqual([1, 2]);
  expect(asked[1]?.url).toBe("https://x.test/a?after=1");
});

test("Retry-After is seconds, a date, or nonsense", async () => {
  const inNinetySeconds = new Date(Date.now() + 90_000).toUTCString();

  const answer = await get([json({}, 429, { "retry-after": inNinetySeconds })]);

  // The date has no milliseconds, so up to one second is lost on the way.
  expect(
    [89, 90].map((seconds) => unavailable("too busy", `${seconds}s`)),
  ).toContainEqual(answer);

  const { api, slept } = createCompany([
    json({}, 429, { "retry-after": "soon" }),
    json({ n: 1 }),
  ]);

  expect((await api.a.get(ab)).status).toBe("ok");
  expect(slept[0]).toBeGreaterThan(700);
});

test("a page of HTML is not offline, it is another shape", async () => {
  await expect(get([new Response("<h1>Hi</h1>")])).rejects.toThrow("not JSON");
});

test("the secret stays with the company it belongs to", async () => {
  const { api, asked } = createCompany([
    json({ n: 1, next: "https://evil.test/a" }),
  ]);

  const pages = api.a.list.all();

  expect((await pages.next()).value).toMatchObject({ n: 1 });
  await expect(pages.next()).rejects.toThrow("evil.test");
  expect(asked).toHaveLength(1);

  const redirect = new Response(null, {
    status: 302,
    headers: { location: "https://evil.test" },
  });

  await expect(get([redirect])).rejects.toThrow("another address");
});

test("nobody climbs out of the path", async () => {
  for (const one of ["..", ".", ""]) {
    await expect(
      createCompany([]).api.a.get({ one, two: "2" }),
    ).rejects.toThrow("needs `one`");
  }
});

test("a wrong input never leaves the house", async () => {
  const { api, asked } = createCompany([]);

  await expect(
    // @ts-expect-error a text is not a number
    api.a.add({ n: "1" }),
  ).rejects.toThrow("wrong input");
  expect(asked).toEqual([]);
});

test("408, and what nobody expected", async () => {
  expect(
    await get([json({}, 408), json({}, 408), json({}, 408)]),
  ).toMatchObject({ because: "too slow" });
  await expect(get([json({ why: "x" }, 418)])).rejects.toThrow("418");
});

test("a limit waits by itself", async () => {
  const { api, slept } = createCompany([json({ n: 1 }), json({ n: 2 })], {
    limit: { times: 1, per: "60ms" },
  });

  await api.a.get(ab);
  expect(slept).toEqual([]);
  await api.a.get(ab);
  expect(slept).toEqual([expect.closeTo(60, -2)]);
});
