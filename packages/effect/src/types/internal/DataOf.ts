import type { Answer, Call } from "@priemskiyyy/dial";

/** What a call answers when all is well: its data, or both when the call describes headers as well. */
export type DataOf<C extends Call> = Good<Answer<C>>;

type Good<Given> = Given extends { status: "ok"; data: infer Data }
  ? Given extends { headers: infer Headers }
    ? { data: Data; headers: Headers }
    : Data
  : never;
