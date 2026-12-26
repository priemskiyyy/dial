/** Each named answer of a call as an error, with a `_tag` in the place of its `status`. Its data come along. */
export type NamedFailure<Given> = Given extends {
  status: "ok" | "unavailable";
}
  ? never
  : {
      [
        Name in keyof Given as Name extends "status" ? "_tag" : Name
      ]: Given[Name];
    };
