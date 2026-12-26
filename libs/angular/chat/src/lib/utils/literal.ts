// libs/angular/chat/src/lib/utils/literal.ts
import { withinJsonDepth } from '@threadplane/content/json';

/**
 * The text a tool call's arguments or result is shown as: a string as it is,
 * anything else as indented JSON. A value past the nesting limit is one line,
 * because its indentation grows with the square of its depth. A value
 * `JSON.stringify` cannot write is named by its kind (`[object Object]`).
 * `String(value)` would not do: it recurses through a nested array too.
 */
export function literal(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, withinJsonDepth(value) ? 2 : 0) ?? '';
  } catch {
    return Object.prototype.toString.call(value);
  }
}
