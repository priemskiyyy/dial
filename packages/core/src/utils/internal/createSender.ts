import type { Duration } from "src/types/Duration";
import type { Attempt } from "src/types/internal/Attempt";
import type { PreparedCall } from "src/types/internal/PreparedCall";
import type { PreparedTry } from "src/types/internal/PreparedTry";
import type { RuntimeOptions } from "src/types/internal/RuntimeOptions";
import type { Send } from "src/types/internal/Send";
import type { Verdict } from "src/types/internal/Verdict";
import type { StandardSchema } from "src/types/StandardSchema";
import { KEY_HEADER } from "src/utils/constants/KEY_HEADER";
import { NAME } from "src/utils/constants/NAME";
import { DialError } from "src/utils/DialError";
import { createLimiter } from "src/utils/internal/createLimiter";
import { createPause } from "src/utils/internal/createPause";
import { createStatusError } from "src/utils/internal/createStatusError";
import { decideWait } from "src/utils/internal/decideWait";
import { isRepeatable } from "src/utils/internal/isRepeatable";
import { judgeStatus } from "src/utils/internal/judgeStatus";
import { listHeaders } from "src/utils/internal/listHeaders";
import { openOnce } from "src/utils/internal/openOnce";
import { openTry } from "src/utils/internal/openTry";
import { parseDuration } from "src/utils/internal/parseDuration";
import { parseRetryAfter } from "src/utils/internal/parseRetryAfter";
import { readShape } from "src/utils/internal/readShape";
import { SecretHeaders } from "src/utils/internal/SecretHeaders";
import { sleepOnTimer } from "src/utils/internal/sleepOnTimer";
import { untilGivenUp } from "src/utils/internal/untilGivenUp";

const TIMEOUT: Duration = "10s";
const TRIES = 3;
const LATER: Duration = "1m";
const NO_JSON = "with something that is not JSON";

/** What came back over the line. */
type Heard = {
  verdict: Verdict;
  status: number;
  headers: Headers;
  text: string;
};

const createBody = (
  call: PreparedCall["call"],
  body: string | undefined,
  headers: Headers,
) => {
  if (!isRepeatable(call)) {
    return openOnce(body ?? "", headers);
  }

  if (body === undefined) {
    return {};
  }

  return { body };
};

const readText = async (response: Response, verdict: Verdict) => {
  if (verdict.type === "good" || "data" in verdict) {
    return response.text();
  }

  if (verdict.type === "unexpected") {
    try {
      return await response.text();
    } catch {
      // The status is worth more than the reason that was cut off behind it.
      return "";
    }
  }

  // Nobody reads it, and an unread body keeps the line busy. Nobody waits for this either: when a wrapper around `fetch` cloned the answer, it only ends with the clone.
  response.body?.cancel().catch(() => {
    // What breaks where nobody listens changes nothing.
  });

  return "";
};

/** What stands in a body. Nothing at all is `null`, and what is not JSON is `undefined`. */
const parseJson = (text: string): unknown => {
  if (text.trim() === "") {
    return null;
  }

  try {
    const value: unknown = JSON.parse(text);

    return value;
  } catch {
    return undefined;
  }
};

/** Sends calls over the network: waits its turn, tries again where that is safe, and says what became of it. */
export const createSender = ({
  auth,
  limit,
  timeout = TIMEOUT,
  tries = TRIES,
  keyHeader = KEY_HEADER,
  // Looked up at every call, so that whoever replaces the global one later, as MSW does, is asked too.
  fetch: ask = (address, request) => fetch(address, request),
  sleep = sleepOnTimer,
}: Omit<RuntimeOptions, "url" | "calls">): Send => {
  if (!Number.isInteger(tries) || tries < 1) {
    throw new Error(`${NAME}: with ${tries} tries nothing is ever sent.`);
  }

  // Throws now if that is no name of a header, and not at the first order.
  new Headers().set(keyHeader, "");

  const pause = createPause(sleep);

  const openGate = () => {
    if (limit === undefined) {
      return undefined;
    }

    return createLimiter(limit, pause);
  };

  const takeTurn = openGate();
  const start = openGate();

  let didAuthWait = false;

  const longest = parseDuration(timeout);

  const createHeaders = ({ call, body }: PreparedCall) => {
    const headers = new SecretHeaders({ accept: "application/json" });

    if (body !== undefined) {
      headers.set(
        "content-type",
        call.body === "form"
          ? "application/x-www-form-urlencoded"
          : "application/json",
      );
    }

    return headers;
  };

  /** Lets `auth` write the secret, and gives back what it answers when it has none. */
  const askAuth = async (headers: Headers, signal: AbortSignal | undefined) => {
    const writing = auth?.(headers);

    if (writing === undefined) {
      return null;
    }

    didAuthWait = true;

    const said = await untilGivenUp(writing, signal);

    // In JavaScript an arrow may give back anything.
    if (said?.status !== "unavailable") {
      return null;
    }

    return said;
  };

  const listen = async (
    prepared: PreparedTry,
    headers: Headers,
    signal: AbortSignal,
  ): Promise<Heard> => {
    const { address, body, call } = prepared;
    const [method = ""] = call.route.split(" ", 1);

    const response = await ask(address, {
      method,
      headers,
      signal,
      // `fetch` would carry every header of your own along, to wherever it points.
      redirect: "manual",
      ...createBody(call, body, headers),
    });

    const { status, headers: told } = response;
    const verdict = judgeStatus(status, prepared);

    return {
      verdict,
      status,
      headers: told,
      text: await readText(response, verdict),
    };
  };

  const interpret = async (
    { title, call, canBeDone }: PreparedTry,
    { verdict, status, headers, text }: Heard,
  ): Promise<Attempt> => {
    const hint =
      canBeDone && !call.route.startsWith("GET ")
        ? ". An earlier try may have done it."
        : "";

    /** `told` says who answered what, for the message. */
    const read = async (
      schema: StandardSchema,
      told: string,
      value: unknown,
      end = "",
    ) =>
      readShape(
        schema,
        value ?? null,
        (problem) =>
          new DialError(
            "changed",
            value === undefined
              ? `${told} ${NO_JSON}${end || "."}`
              : `${told} in another shape: ${problem}${end}`,
          ),
        (read) => read,
      );

    if (verdict.type === "named") {
      const { name, data } = verdict;

      return {
        type: "answered",
        reply: {
          type: "other",
          answer: {
            status: name,
            ...(data && {
              data: await read(
                data,
                `${title} answered ${status}`,
                parseJson(text),
                hint,
              ),
            }),
          },
        },
      };
    }

    if (verdict.type === "good") {
      const told = `${title} answered`;
      const value = parseJson(text);

      // Also for a schema that takes nothing at all: a page of a proxy is no answer of theirs.
      if (value === undefined) {
        throw new DialError("changed", `${told} ${NO_JSON}.`);
      }

      const data = await read(call.output, told, value);

      return {
        type: "answered",
        reply: {
          type: "data",
          answer: {
            status: "ok",
            data,
            ...(call.headers && {
              headers: await read(
                call.headers,
                `${told} with headers`,
                listHeaders(headers),
              ),
            }),
          },
          headers,
        },
      };
    }

    if (verdict.type === "unavailable") {
      const asked = parseRetryAfter(headers.get("retry-after"), Date.now());

      return { type: "failed", because: verdict.because, asked };
    }

    throw createStatusError(verdict.type, { title, status, text, hint });
  };

  const tryOnce = async (prepared: PreparedTry): Promise<Attempt> => {
    const { key, signal } = prepared;
    const places: ((() => void) | undefined)[] = [];

    // Whoever leaves before a request went out, or gets no secret for it, takes nothing from the limit.
    const giveBack = () => {
      for (const leave of places) {
        leave?.();
      }
    };

    const headers = createHeaders(prepared);

    let one: ReturnType<typeof openTry>;
    let heard: Heard;

    signal?.throwIfAborted();

    try {
      places.push(await takeTurn?.(signal));

      const away = await askAuth(headers, signal);

      if (away !== null) {
        giveBack();

        return { type: "answered", reply: { type: "other", answer: away } };
      }

      // Everybody who waited for the same fresh token would start at once. From the first wait on, it counts those who did not wait as well.
      if (didAuthWait) {
        places.push(await start?.(signal));
      }

      if (key !== undefined) {
        headers.set(keyHeader, key);
      }

      // Throws for whoever left meanwhile. From here to the request, nobody waits for anything any more.
      one = openTry(longest, signal);
    } catch (error) {
      giveBack();

      throw error;
    }

    try {
      // Also when a `fetch` of your own forgets the signal.
      heard = await untilGivenUp(
        listen(prepared, headers, one.signal),
        one.signal,
      );
    } catch {
      signal?.throwIfAborted();

      return {
        type: "failed",
        because: one.signal.aborted ? "too slow" : "offline",
        asked: null,
      };
    } finally {
      one.close();
    }

    return interpret(prepared, heard);
  };

  return async (prepared) => {
    const most = isRepeatable(prepared.call) ? tries : 1;

    let canBeDone = false;

    for (let count = 1; ; count += 1) {
      const attempt = await tryOnce({ ...prepared, canBeDone });

      if (attempt.type === "answered") {
        return attempt.reply;
      }

      const { because, asked } = attempt;

      // Too busy means that they did not even begin. After anything else nobody knows.
      if (because !== "too busy") {
        canBeDone = true;
      }

      const wait = decideWait({
        count,
        because,
        asked,
        chance: Math.random(),
      });

      if (count >= most || wait === null) {
        const again: Duration = asked === null ? LATER : `${asked}s`;

        return {
          type: "other",
          answer: { status: "unavailable", because, again: { in: again } },
        };
      }

      await pause(wait, prepared.signal);
    }
  };
};
