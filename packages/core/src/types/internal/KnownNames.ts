/** Every name in every member of a union, but none for `{ [name: string]: ... }`, and none of what could be anything. */
export type KnownNames<Fields> = Fields extends unknown
  ? Extract<
      keyof {
        [Name in keyof Fields as string extends Name ? never : Name]: unknown;
      },
      string
    >
  : never;
