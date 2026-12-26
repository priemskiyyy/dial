/** One object instead of an intersection, so that a hover shows its fields. */
export type Flat<T> = { [Key in keyof T]: T[Key] } & {};
