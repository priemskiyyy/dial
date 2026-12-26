/**
 * What goes beside the input: a signal to give up, and the key where a call needs one.
 *
 * @example
 * ```ts
 * const options: CallOptions<"required"> = { key: job.id, signal: request.signal };
 * ```
 */
export type CallOptions<Key extends "required" | undefined = undefined> = {
  /** Stops waiting, also between two tries. The call then throws the reason of the signal. */
  signal?: AbortSignal | undefined;
} & ("required" extends Key
  ? {
      /** Names this one intention. The company does it once, however often it is asked with this key. */
      key: string;
    }
  : { key?: never });
