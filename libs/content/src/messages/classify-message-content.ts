import { createJsonDepthGuard } from '../json/depth.js';

/**
 * What the text of one message is, decided from its first non-whitespace
 * characters and whether delivery has finished.
 *
 * @experimental
 */
export type ContentClassification =
  | { readonly kind: 'pending' }
  | { readonly kind: 'markdown' }
  | { readonly kind: 'json-render'; readonly settled: boolean }
  | { readonly kind: 'a2ui'; readonly source: string };

const MARKER = '---a2ui_JSON---';
const PENDING: ContentClassification = Object.freeze({ kind: 'pending' });
const MARKDOWN: ContentClassification = Object.freeze({ kind: 'markdown' });
const CANDIDATE: ContentClassification = Object.freeze({
  kind: 'json-render',
  settled: false,
});
const SETTLED: ContentClassification = Object.freeze({
  kind: 'json-render',
  settled: true,
});
// The whitespace of JSON, and nothing else: space, tab, line feed, return.
const JSON_TEXT = /[^ \t\n\r]/g;

/**
 * The prefix that marks a message as an A2UI stream. A function, not a
 * constant, so every runtime export of this entry is a function.
 *
 * @experimental
 */
export function a2uiMarker(): string {
  return MARKER;
}

// A plain object: not an array, a Map, a Date or another exotic object.
const plain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  Object.prototype.toString.call(value) === '[object Object]';
const own = (value: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

/**
 * Whether a value is a JSON Render spec that can be rendered: a plain object
 * whose own `root` is a string and whose own `elements` is a plain object
 * holding that root as an own key, with a plain object value that has a
 * string `type`.
 *
 * {@link classifyMessageContent} applies it to completed text that parses. A
 * framework applies it to the tree its partial parser materialized, to
 * resolve a candidate that is not settled.
 *
 * @experimental
 */
export function renderableSpec(value: unknown): boolean {
  if (!plain(value) || !own(value, 'root') || !own(value, 'elements'))
    return false;
  const { root, elements } = value;
  if (typeof root !== 'string' || !plain(elements) || !own(elements, root))
    return false;
  const element = elements[root];
  return plain(element) && typeof element['type'] === 'string';
}

/**
 * Classifies message text as Markdown, a JSON Render spec or an A2UI stream.
 * Pure and stateless.
 *
 * Text whose first character after JSON whitespace (space, tab, line feed,
 * return) is `{` follows the JSON Render rule:
 *
 * - When the first character after the brace and JSON whitespace is neither
 *   `"` nor `}`, the text is Markdown in both phases, so `{name} said` is
 *   prose at once.
 * - While streaming it is a candidate: `json-render`, not settled.
 * - When complete and the text parses as JSON, it is `json-render` and
 *   settled if {@link renderableSpec} accepts the value, and Markdown
 *   otherwise.
 * - When complete and the text does not parse (a truncated spec, a spec
 *   followed by prose, or JSON nested past the 128 levels a parser here
 *   reads), it stays a candidate: `json-render`, not settled. A
 *   framework resolves it by applying {@link renderableSpec} to the tree its
 *   own partial parser materialized, and treats a complete candidate that is
 *   not renderable as Markdown with actions.
 *
 * A strict prefix of the A2UI marker is `pending` while streaming. When
 * complete, nothing stays pending and everything undecided is Markdown.
 *
 * @experimental
 */
export function classifyMessageContent(
  content: string,
  phase: 'streaming' | 'complete'
): ContentClassification {
  const complete = phase === 'complete';
  JSON_TEXT.lastIndex = 0;
  const brace = JSON_TEXT.exec(content);
  if (brace?.[0] === '{') {
    const after = JSON_TEXT.exec(content)?.[0];
    if (after !== undefined && after !== '"' && after !== '}') return MARKDOWN;
    if (!complete) return CANDIDATE;
    if (createJsonDepthGuard()(content) < content.length) return CANDIDATE;
    let value: unknown;
    try {
      value = JSON.parse(content);
    } catch {
      return CANDIDATE;
    }
    return renderableSpec(value) ? SETTLED : MARKDOWN;
  }
  const start = content.search(/\S/);
  if (start === -1) return complete ? MARKDOWN : PENDING;
  if (content.startsWith(MARKER, start))
    return Object.freeze({
      kind: 'a2ui',
      source: content.slice(start + MARKER.length),
    });
  return !complete && MARKER.startsWith(content.slice(start))
    ? PENDING
    : MARKDOWN;
}
