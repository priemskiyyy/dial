type Identity<T> = <U>(value: U) => U extends T ? 1 : 2;

/** `true` only for the very same type. `any` and a wider type are not the same. */
export type Equal<A, B> = Identity<A> extends Identity<B> ? true : false;
