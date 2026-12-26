/** A call of any API as the code sees it. */
export type RuntimeCaller = (
  input?: object,
  options?: { key?: string; signal?: AbortSignal | undefined },
) => Promise<{ status: string; data?: unknown; headers?: unknown }>;
