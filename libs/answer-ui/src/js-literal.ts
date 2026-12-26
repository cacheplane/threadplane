/**
 * Writes data into program text as a JavaScript literal. JSON leaves U+2028
 * and U+2029 as they are, and JavaScript before ES2019 ends a string at
 * either one. Every value that becomes part of a program goes through here;
 * names and operators never do, they come from the compiler's own lists.
 */
export function jsLiteral(value: unknown): string {
  // JSON would write null, and the program would go on with a wrong value.
  if (typeof value === 'number' && !Number.isFinite(value))
    throw Error('Number too large: write one below 1.8e308');
  return JSON.stringify(value).replace(/[\u2028\u2029]/g, (mark) =>
    mark === '\u2028' ? '\\u2028' : '\\u2029'
  );
}
