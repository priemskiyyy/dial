import type { Authenticate } from "src/types/Authenticate";
import type { CallTree } from "src/types/CallTree";
import type { Duration } from "src/types/Duration";

/**
 * Whom you call, and how.
 *
 * @example
 * ```ts
 * const options: DialOptions<typeof calls> = { url: "https://api.prints.test/v1", auth: bearer(secret), calls };
 * ```
 */
export type DialOptions<T extends CallTree = CallTree> = {
  /** Where their API begins. The secret never goes to another origin. */
  url: string;
  /** The calls that you use. */
  calls: T;
  /** Gets the headers of every try, and puts the secret in. The `timeout` does not count here. */
  auth?: Authenticate | undefined;
  /** How often they may be asked. Waits by itself, and counts in this process only. On Cloudflare Workers, only inside of one request. */
  limit?: { times: number; per: Duration } | undefined;
  /** How long one try may take, with its body. The default is `"10s"`. */
  timeout?: Duration | undefined;
  /** How often a call is tried, where trying again is safe. The default is 3. */
  tries?: number | undefined;
  /** The header that carries the key. The default is `"idempotency-key"`. */
  keyHeader?: string | undefined;
  /** Sends one request. The default is the global `fetch`, looked up at every call. The body of a `POST` or a `PATCH` without a key is a stream, so that nobody can send it twice. */
  fetch?:
    ((address: string, request: RequestInit) => Promise<Response>) | undefined;
  /** Waits between two tries and for the limit. The default is a timer, which the signal stops. */
  sleep?:
    | ((milliseconds: number, signal?: AbortSignal) => Promise<unknown>)
    | undefined;
};
