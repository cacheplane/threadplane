import { withinJsonDepth } from '@threadplane/content/json';

/**
 * The text a tool call's arguments or result is shown as: a string as it is,
 * anything else as indented JSON. A value past the nesting limit is one line,
 * because its indentation grows with the square of its depth. It runs while a
 * transcript renders, so a value `JSON.stringify` cannot write, such as one
 * nested tens of thousands of levels deep, is named by its kind
 * (`[object Object]`) instead of throwing.
 */
export function literal(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, withinJsonDepth(value) ? 2 : 0) ?? '';
  } catch {
    return Object.prototype.toString.call(value);
  }
}
