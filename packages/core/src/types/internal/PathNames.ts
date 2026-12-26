type Letter =
  | "a"
  | "b"
  | "c"
  | "d"
  | "e"
  | "f"
  | "g"
  | "h"
  | "i"
  | "j"
  | "k"
  | "l"
  | "m"
  | "n"
  | "o"
  | "p"
  | "q"
  | "r"
  | "s"
  | "t"
  | "u"
  | "v"
  | "w"
  | "x"
  | "y"
  | "z";

type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";

// The same characters as `\w` in `prepareCall`, so that the types and the address always agree on where a name ends.
type NameCharacter = Letter | Uppercase<Letter> | Digit | "_";

type ReadName<
  Text extends string,
  Name extends string = "",
> = Text extends `${infer Character}${infer Rest}`
  ? Character extends NameCharacter
    ? ReadName<Rest, `${Name}${Character}`>
    : Name
  : Name;

/** Every `:name` in a path. A colon right behind a letter, a digit or an underscore is only a colon, as in `/messages:send`. */
export type PathNames<Path extends string> =
  Path extends `${infer Before}:${infer After}`
    ? NameBehind<Before, After> | PathNames<After>
    : never;

type NameBehind<
  Before extends string,
  After extends string,
> = Before extends `${string}${NameCharacter}`
  ? never
  : Exclude<ReadName<After>, "">;
