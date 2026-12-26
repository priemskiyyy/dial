/** What the command reads and writes, so that a test can stand in for the process. */
export type Io = {
  out: (text: string) => void;
  err: (text: string) => void;
  /** What failed while nobody waited for it. The process adds to it at any time. */
  failed: unknown[];
  /** What the module at this path exports. The path may start where the command runs. */
  load: (file: string) => Promise<unknown>;
};
