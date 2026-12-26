// The nesting limit of an A2UI frame (`decodeA2ui`). The deepest JSON document
// recorded in this repository has 10 levels, and the parsers that read a
// message recurse once per level: they overflow the stack near 3,000.
const LIMIT = 128;

/**
 * Creates a guard for one JSON text that may still be arriving. Give it each
 * new piece of the text before the piece is parsed. It returns how much of
 * that piece may be parsed: its length, or the position of the bracket that
 * opens level 129. After that bracket it returns 0 for every piece.
 *
 * A message stopped here is read as if it had a syntax error at the bracket.
 *
 * Only the new piece is scanned, so the total work is proportional to the
 * length of the text however it is split. Brackets in strings do not count,
 * and a string or an escape may continue in the next piece. The guard does
 * not check the syntax otherwise; that is left to the parser.
 *
 * @experimental
 */
export function createJsonDepthGuard(): (text: string) => number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  return (text) => {
    if (depth > LIMIT) return 0;
    for (let at = 0; at < text.length; at++) {
      const char = text[at];
      if (escaped) escaped = false;
      else if (char === '"') inString = !inString;
      else if (inString) escaped = char === '\\';
      else if (char === '{' || char === '[') {
        if (++depth > LIMIT) return at;
      } else if (char === '}' || char === ']') depth--;
    }
    return text.length;
  };
}

/**
 * Whether a value that is already parsed, such as a tool call's arguments,
 * nests at most the 128 levels {@link createJsonDepthGuard} lets text open.
 * Ask before anything that recurses through the value.
 *
 * It reads the value at most once and never deeper than the limit, so it does
 * not overflow the stack itself, and a cyclic value is simply too deep.
 *
 * @experimental
 */
export function withinJsonDepth(value: unknown): boolean {
  return within(value, LIMIT);
}

function within(value: unknown, levels: number): boolean {
  return (
    typeof value !== 'object' ||
    value === null ||
    (levels > 0 &&
      Object.values(value).every((item) => within(item, levels - 1)))
  );
}
