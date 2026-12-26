declare const hint: unique symbol;

/**
 * A type no value has. The compiler prints its sentence at the mistake, and the sentence says what to write instead.
 *
 * @example
 * ```ts
 * type Wrong = Hint<'"id" is in the path already. Take it out of input'>;
 * ```
 */
export type Hint<Sentence extends string> = { [hint]: Sentence };
