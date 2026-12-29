/**
 * A format an assistant answer can take. `markdown` is always available. `intelligent-ui` is
 * the former name of `answer-ui`: the same format, kept for saved values and existing graphs.
 */
export type GenerativeUiFormat =
  | 'a2ui'
  | 'json-render'
  | 'answer-ui'
  | 'markdown'
  | 'intelligent-ui';

const FORMATS: readonly unknown[] = ['a2ui', 'json-render', 'answer-ui', 'markdown'];
const current = (value: unknown): unknown => (value === 'intelligent-ui' ? 'answer-ui' : value);

/** The requested format, client capabilities and server policy for the next reply. */
export interface SelectGenerativeUiFormatInput {
  /** What the next answer should use, for example a `gen_ui_mode` value from state. Untrusted. */
  preference?: string | null;
  /**
   * The formats the client says it can render. Leave it undefined when the client did not
   * advertise: the preference and the fallback are then trusted, and `null` is read the same
   * way. Any other value that is not an array rules out every format but `markdown`.
   */
  supported?: readonly string[] | null;
  /** The formats this deployment may produce. Server configuration, never client input. */
  allowed: readonly GenerativeUiFormat[];
  /**
   * Used when the preference cannot be honored. Must be `markdown` or in `allowed`, and is
   * replaced by `markdown` when `supported` is given and leaves it out. Default `markdown`.
   */
  fallback?: GenerativeUiFormat;
}

/**
 * Experimental. Picks the format for the next answer. The result is the preference when it
 * is a known format, is in `allowed`, and `supported` is undefined or contains it. Otherwise
 * it is the fallback, and `markdown` when the fallback is itself unknown, not allowed, or
 * left out of a `supported` that was given. A missing or unknown preference is the fallback.
 *
 * Two rules keep the result readable. An explicit `markdown` preference is always honored,
 * whatever `allowed` and `supported` say, because every client reads Markdown. And the
 * result is never a format outside `allowed` or one the client ruled out through
 * `supported`, except `markdown`.
 *
 * `intelligent-ui` and `answer-ui` name one format. Either matches the other, and the result
 * is spelled as `allowed` spells it, so a graph that still uses the old name keeps working.
 *
 * Advertised support only stops the server producing something the client cannot read. It
 * never authorizes execution on the client.
 */
export function selectGenerativeUiFormat(input: SelectGenerativeUiFormatInput): GenerativeUiFormat {
  // Values arrive from graph state and configuration, so the checks are on runtime values.
  const allowed: readonly unknown[] = Array.isArray(input.allowed) ? input.allowed : [];
  const supported: unknown = input.supported;
  const listed = (list: readonly unknown[], value: unknown): unknown =>
    list.includes(value) ? value : list.find((each) => current(each) === current(value));
  const usable = (value: unknown): GenerativeUiFormat | undefined =>
    FORMATS.includes(current(value)) &&
    (supported == null || (Array.isArray(supported) && listed(supported, value) !== undefined))
      ? (listed(allowed, value) as GenerativeUiFormat | undefined)
      : undefined;
  const preference: unknown = input.preference;
  // Every client reads Markdown, so asking for it never depends on configuration.
  if (preference === 'markdown') return 'markdown';
  const fallback: unknown = input.fallback === undefined ? 'markdown' : input.fallback;
  return usable(preference) ?? usable(fallback) ?? 'markdown';
}
