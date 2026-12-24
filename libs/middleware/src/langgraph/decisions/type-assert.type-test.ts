/**
 * Type-level assertions shared by the decision type tests. `Equal` is exact:
 * it fails when one side adds, drops or changes an optional or readonly
 * member, where mutual assignability would still pass.
 */
export type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
export type Assert<T extends true> = T;
