/** The class attribute for the names that are set, in order. */
export const classNames = (
  ...names: readonly (string | false | null | undefined)[]
): string => names.filter(Boolean).join(' ');
