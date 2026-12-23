import { compileQuestions, readAnswers, setOwn } from './compile.js';
import type {
  AnswersOf,
  DecisionDefinitionLike,
  DecisionModel,
  DecisionOutcome,
  DecisionQuestion,
  DecisionRecord,
} from './types.js';

const DEFAULT_TIMEOUT_MS = 2000;

const STATUSES: ReadonlySet<unknown> = new Set(['acted', 'suggested', 'abstained', 'failed']);

/** What `decide` needs for one decision: the input, the model, and how to handle time and failure. */
export interface DecideOptions {
  /** What the model decides about, sent as the request's `state`. Never recorded. */
  readonly input: unknown;
  /** A decision model, or a function returning one (called inside the fail-open guard). */
  readonly model: DecisionModel | (() => DecisionModel);
  /**
   * The node's config, passed whole to `model.invoke` (with `signal` replaced by
   * one that also aborts on the timeout), so the model's run nests under the
   * node in traces. Aborting `signal` rejects `decide` with its reason.
   */
  readonly config?: { readonly signal?: AbortSignal };
  /**
   * How long the model may take, in milliseconds. Default 2000. A non-finite
   * value, or one above 2^31-1, sets no timer, so only `config.signal` bounds
   * the call. Zero or a negative number rejects with a `RangeError` before the
   * model is called, whatever `onError` says.
   */
  readonly timeoutMs?: number;
  /** `'fallback'` (default) returns a failed record; `'throw'` rethrows the error. */
  readonly onError?: 'fallback' | 'throw';
  /** Correlation with the transcript, copied onto the record. */
  readonly correlate?: { readonly messageId?: string; readonly toolCallId?: string };
  /** Copy the definition's questions onto the record, for debugging. */
  readonly includeQuestions?: boolean;
}

/** What `decide` returns: the typed answers, the outcome, and the record to store in state. */
export interface DecideResult<TQuestions> {
  readonly record: DecisionRecord;
  /** The typed answers, or undefined exactly when the decision failed. */
  readonly answers: AnswersOf<TQuestions> | undefined;
  readonly outcome: DecisionOutcome;
  /**
   * What went wrong, when the decision failed open (`onError: 'fallback'`):
   * the model's or the model factory's error, the reason an answer was
   * rejected, what `resolve` threw, or on a timeout an `Error` named
   * `TimeoutError`. Absent on success. Log from here; it is never written to
   * the record or to state.
   */
  readonly error?: unknown;
}

type ModelResponse = Awaited<ReturnType<DecisionModel['invoke']>>;

function isOutcome(value: unknown): value is DecisionOutcome {
  return (
    !!value &&
    typeof value === 'object' &&
    STATUSES.has((value as { status?: unknown }).status)
  );
}

function inputTokensOf(usage: unknown): number | undefined {
  if (!usage || typeof usage !== 'object') return undefined;
  for (const key of ['input_tokens', 'inputTokens'] as const) {
    const value = (usage as Record<string, unknown>)[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return undefined;
}

function timeoutError(timeoutMs: number): Error {
  const error = new Error(`Decision model did not answer within ${timeoutMs} ms`);
  error.name = 'TimeoutError';
  return error;
}

/**
 * Calls the model with a signal that aborts on the caller's signal or after
 * `timeoutMs` (when given), and settles as soon as that signal aborts, so a
 * model that ignores the signal cannot keep the caller waiting. The timer is a
 * plain `setTimeout` rather than `AbortSignal.timeout` so it is cleared when the
 * call settles.
 */
async function invokeWithin(
  model: DecisionModel,
  request: { state: unknown; questions: Record<string, unknown> },
  config: DecideOptions['config'],
  timeoutMs: number | undefined,
  onTimeout: () => void
): Promise<ModelResponse> {
  const timeout = new AbortController();
  const caller = config?.signal;
  const signal = caller ? AbortSignal.any([caller, timeout.signal]) : timeout.signal;
  const timer =
    timeoutMs === undefined
      ? undefined
      : setTimeout(() => {
          onTimeout();
          timeout.abort(timeoutError(timeoutMs));
        }, timeoutMs);
  let onAbort: (() => void) | undefined;
  // Built before the model is called, and rejecting at once when the signal is
  // already aborted, since an aborted signal never fires 'abort' again.
  const aborted = new Promise<never>((_resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  // Whichever side loses must not surface as an unhandled rejection.
  aborted.catch(() => undefined);
  try {
    if (signal.aborted) return await aborted;
    const call = Promise.resolve(model.invoke(request, { ...config, signal }));
    call.catch(() => undefined);
    return await Promise.race([call, aborted]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

const MAX_TIMER_MS = 2 ** 31 - 1;

/** The timer length, or undefined for no timer. Throws on zero or a negative number. */
function timerLength(timeoutMs: number): number | undefined {
  if (!Number.isFinite(timeoutMs) || timeoutMs > MAX_TIMER_MS) return undefined;
  if (timeoutMs <= 0) {
    throw new RangeError(`decide: timeoutMs must be positive, got ${timeoutMs}`);
  }
  return timeoutMs;
}

function copyQuestions(
  questions: Readonly<Record<string, DecisionQuestion>>
): Record<string, DecisionQuestion> {
  const copy: Record<string, DecisionQuestion> = {};
  for (const [id, question] of Object.entries(questions)) {
    setOwn(
      copy,
      id,
      question.type === 'choice'
        ? { ...question, options: { ...question.options } }
        : question.type === 'score'
        ? { ...question, levels: [...question.levels] }
        : { ...question }
    );
  }
  return copy;
}

/**
 * Asks a decision model the definition's questions about `input`, runs the
 * definition's `resolve` policy over the answers and returns a plain record to
 * store under `decisions` in graph state. It writes nothing itself: return
 * `{ decisions: [record] }` from the node.
 *
 * With `onError: 'fallback'` (the default) a model error, a timeout, a missing
 * or malformed answer, or a failing policy resolves with
 * `outcome: { status: 'failed', reason: 'error' | 'timeout' }` and no answers,
 * and the swallowed error on the result's `error` (never on the record).
 * An abort of `config.signal` always rejects with the signal's reason. The
 * record never holds the input.
 */
export async function decide<TQuestions extends Record<string, DecisionQuestion>>(
  definition: DecisionDefinitionLike<TQuestions>,
  options: DecideOptions
): Promise<DecideResult<TQuestions>> {
  const caller = options.config?.signal;
  caller?.throwIfAborted();
  const timeoutMs = timerLength(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  let response: ModelResponse | undefined;
  let answers: AnswersOf<TQuestions> | undefined;
  let outcome: DecisionOutcome;
  let timedOut = false;
  let failure: { error: unknown } | undefined;
  let latencyMs: number | undefined;
  const started = performance.now();
  const measure = () => {
    latencyMs ??= Math.max(0, Math.round(performance.now() - started));
  };

  try {
    const model = typeof options.model === 'function' ? options.model() : options.model;
    response = await invokeWithin(
      model,
      { state: options.input, questions: compileQuestions(definition.questions) },
      options.config,
      timeoutMs,
      () => {
        timedOut = true;
      }
    );
    measure();
    const read = readAnswers(definition.questions, response.answers) as AnswersOf<TQuestions>;
    const resolved: unknown = definition.resolve ? definition.resolve(read) : { status: 'acted' };
    if (!isOutcome(resolved)) {
      throw new TypeError(
        `Decision "${definition.name}" resolve returned ${JSON.stringify(resolved) ?? String(resolved)}, which is not an outcome`
      );
    }
    answers = read;
    outcome = resolved;
  } catch (error) {
    measure();
    if (caller?.aborted) throw caller.reason;
    const cause = timedOut && timeoutMs !== undefined ? timeoutError(timeoutMs) : error;
    if (options.onError === 'throw') throw cause;
    failure = { error: cause };
    answers = undefined;
    outcome = { status: 'failed', reason: timedOut ? 'timeout' : 'error' };
  }

  const model = typeof response?.model === 'string' ? response.model : undefined;
  const requestId = typeof response?.requestId === 'string' ? response.requestId : undefined;
  // @langchain/core's ClassifierResponse reports usage as `usage_metadata`.
  const inputTokens =
    inputTokensOf(response?.usage) ??
    inputTokensOf((response as { usage_metadata?: unknown } | undefined)?.usage_metadata);
  const { messageId, toolCallId } = options.correlate ?? {};

  const record: DecisionRecord = {
    id: crypto.randomUUID(),
    name: definition.name,
    ...(definition.version !== undefined ? { version: definition.version } : {}),
    site: 'run',
    answers: answers ?? {},
    outcome,
    ...(model !== undefined ? { model } : {}),
    ...(requestId !== undefined ? { requestId } : {}),
    latencyMs,
    ...(inputTokens !== undefined ? { inputTokens } : {}),
    at: new Date().toISOString(),
    ...(messageId !== undefined ? { messageId } : {}),
    ...(toolCallId !== undefined ? { toolCallId } : {}),
    ...(options.includeQuestions ? { questions: copyQuestions(definition.questions) } : {}),
  };
  return failure ? { record, answers, outcome, error: failure.error } : { record, answers, outcome };
}
