/** A format an assistant answer can take. `markdown` is always available. */
export type GenerativeUiFormat = 'a2ui' | 'json-render' | 'intelligent-ui' | 'markdown';

const FORMATS: readonly string[] = ['a2ui', 'json-render', 'intelligent-ui', 'markdown'];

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
 * Advertised support only stops the server producing something the client cannot read. It
 * never authorizes execution on the client.
 */
export function selectGenerativeUiFormat(input: SelectGenerativeUiFormatInput): GenerativeUiFormat {
  // Values arrive from graph state and configuration, so the checks are on runtime values.
  const allowed: readonly unknown[] = Array.isArray(input.allowed) ? input.allowed : [];
  const supported: unknown = input.supported;
  const known = (value: unknown): value is GenerativeUiFormat =>
    typeof value === 'string' && FORMATS.includes(value);
  const usable = (value: unknown): value is GenerativeUiFormat =>
    known(value) &&
    allowed.includes(value) &&
    (supported == null || (Array.isArray(supported) && supported.includes(value)));
  const preference: unknown = input.preference;
  // Every client reads Markdown, so asking for it never depends on configuration.
  if (preference === 'markdown') return 'markdown';
  if (usable(preference)) return preference;
  const fallback: unknown = input.fallback === undefined ? 'markdown' : input.fallback;
  return usable(fallback) ? fallback : 'markdown';
}
