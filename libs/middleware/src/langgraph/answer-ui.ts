import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { CallbackManager } from '@langchain/core/callbacks/manager';
import {
  AIMessage,
  AIMessageChunk,
  SystemMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';
import {
  createAnswerUi, type AnswerUi, type AnswerUiContext, type PreparedAnswerUi,
} from '../answer-ui/index.js';

// Where providers report why generation stopped, and the values that mean the answer was
// cut short or withheld. Values are compared without regard to case. A spelling outside
// these lists is not detected.
const REASON_KEYS = ['finish_reason', 'stop_reason', 'done_reason', 'finishReason', 'stopReason'];
const TRUNCATED: readonly string[] = [
  'length',
  'max_tokens',
  'max_output_tokens',
  'model_context_window_exceeded',
  'content_filter',
  'content_filtered',
  'guardrail_intervened',
  'safety',
  'recitation',
  'refusal',
];

/** Records the run ID of the last chat model call made under a config. */
class ModelRun extends BaseCallbackHandler {
  name = 'threadplane_answer_ui_model_run';
  // The run ID must be known when `invoke` returns, so this handler is never backgrounded.
  override awaitHandlers = true;
  id: string | undefined;

  override handleChatModelStart(_llm: unknown, _messages: unknown, runId: string): void {
    this.id = runId;
  }
}

function withModelRun(config: RunnableConfig | undefined, run: ModelRun): RunnableConfig {
  const callbacks = config?.callbacks;
  if (callbacks instanceof CallbackManager) {
    return { ...config, callbacks: callbacks.copy([run]) };
  }
  return { ...config, callbacks: Array.isArray(callbacks) ? [...callbacks, run] : [run] };
}

function checkedInstructions(text: string): string {
  if (typeof text !== 'string' || !text.trim())
    throw new Error('Missing interactive answer instructions');
  return text;
}

function incomplete(result: AIMessage): boolean {
  const metadata = result.response_metadata ?? {};
  // Read every reason. A normal value under one key can accompany truncation under another.
  return (
    !!result.tool_calls?.length ||
    !!result.invalid_tool_calls?.length ||
    metadata['status'] === 'incomplete' ||
    metadata['incomplete_details'] != null ||
    REASON_KEYS.some((key) => {
      const reason: unknown = metadata[key];
      return typeof reason === 'string' && TRUNCATED.includes(reason.toLowerCase());
    })
  );
}

// Mirror the line rules of content's scanFences without importing a Markdown renderer.
// This is only a format hint. No previous source is returned, evaluated or authorized.
const OPENING = /^( {0,3})(?:(`{3,})([^`]*)|(~{3,})([^]*))$/;

function hasBlock(content: AIMessage['content']): boolean {
  const parts: string[] = [];
  let units = 0;
  for (const part of typeof content === 'string' ? [content] : content) {
    const text = typeof part === 'string' ? part : part?.type === 'text' ? part.text : '';
    if (typeof text !== 'string' || !text) continue;
    units += text.length;
    if (units > 65_536) return false;
    parts.push(text);
  }
  let marks = '';
  let candidate = false;
  let body = false;
  for (const line of parts.join('').split(/\r\n?|\n/)) {
    if (!marks) {
      const match = OPENING.exec(line);
      if (!match) continue;
      marks = match[2] ?? match[4];
      const language = (match[3] ?? match[5]).trim();
      candidate = !match[1] && marks.length === 3 &&
        (language === 'answer-ui-v1' || language === 'threadplane-ui-v1');
      body = false;
    } else {
      const trimmed = line.trim();
      let n = 0;
      while (trimmed[n] === marks[0]) n++;
      if (n >= marks.length && n === trimmed.length) {
        if (candidate && body) return true;
        marks = '';
      } else if (trimmed) body = true;
    }
  }
  return false;
}

// Like BaseMessage.text, but avoid joining a whole multipart upload for a short suffix.
function questionText(content: BaseMessage['content']): string {
  const limit = 8192;
  if (typeof content === 'string' && content.length <= limit) return content;
  const parts = typeof content === 'string' ? [content] : content;
  let remaining = 2 * limit; // At most two UTF-16 units per code point.
  const pieces: string[] = [];
  for (let i = parts.length - 1; i >= 0 && remaining > 0; i--) {
    const part = parts[i];
    const text = typeof part === 'string' ? part : part?.type === 'text' ? part.text : '';
    if (typeof text !== 'string' || !text) continue;
    pieces.push(text.slice(-remaining));
    remaining -= text.length;
  }
  const text = pieces.reverse().join('');
  return text.length > limit ? Array.from(text).slice(-limit).join('') : text;
}

type ResolveInstructions = (
  questions: readonly string[],
  context?: { readonly previousBlock?: boolean }
) => string;

function resolveInstructions(messages: readonly BaseMessage[], resolve: ResolveInstructions): string {
  const questions: string[] = [];
  let previous: BaseMessage | undefined;
  for (let i = messages.length - 1; i >= 0 && questions.length < 3; i--) {
    const message = messages[i];
    if (
      message.type === 'human' ||
      (message.type === 'generic' && 'role' in message && message.role === 'user')
    ) {
      // Keep an empty turn for a non-text request so an older question never becomes current.
      questions.push(questionText(message.content));
    } else if (questions.length === 1 && !previous && message.type !== 'system') {
      // Only the final reply between the two latest questions can describe the last turn.
      previous = message;
    }
  }
  questions.reverse();
  if (
    questions.length >= 2 &&
    previous instanceof AIMessage &&
    !(previous instanceof AIMessageChunk) &&
    !incomplete(previous) &&
    hasBlock(previous.content)
  ) {
    return resolve(questions, { previousBlock: true });
  }
  return resolve(questions);
}

type State = { messages: BaseMessage[] };
type ReadTurn<T> = (state: State, config: RunnableConfig) => T;

export interface AnswerUiNodeOptions {
  readonly ui?: AnswerUi;
  readonly system?: string;
  readonly selection?: ReadTurn<unknown>;
  readonly context?: ReadTurn<AnswerUiContext | undefined>;
  readonly toolSelections?: ReadTurn<readonly unknown[]>;
  readonly compile?: (text: string) => unknown;
  readonly onPrepare?: (diagnostics: PreparedAnswerUi['diagnostics']) => void;
}

/** Compose instructions for one model invocation. Preserve prior tool calls,
 * multipart content and message order. Never store the result in graph state. */
export function answerUiMessages({ messages, system, prepared }: {
  messages: readonly BaseMessage[];
  system?: string;
  prepared: PreparedAnswerUi;
}): BaseMessage[] {
  return withSystemInstructions(messages, checkedInstructions(prepared.instructions), system);
}

/** Shared by the planner and writer. Preserve the host's system message. */
export function withSystemInstructions(
  messages: readonly BaseMessage[], instructions: string, system?: string
): BaseMessage[] {
  const first = messages[0];
  if (first instanceof SystemMessage) {
    const extra = [system && system !== first.text ? system : '', instructions].filter(Boolean).join('\n\n');
    const content = typeof first.content === 'string' ? [first.content, extra].filter(Boolean).join('\n\n')
      : [...first.content, { type: 'text' as const, text: extra }];
    return [new SystemMessage({ ...first.lc_kwargs, content }), ...messages.slice(1)];
  }
  return [new SystemMessage([system, instructions].filter(Boolean).join('\n\n')), ...messages];
}

/**
 * Experimental final node for a dedicated interactive answer route. Use an unbound model.
 * Omit instructions for core only or pass an options object for a trusted planner.
 * Pass static instructions or a resolver receiving up to three recent human messages in
 * chronological order, each limited to its last 8,192 Unicode code points of text.
 * The resolver also receives `{ previousBlock: true }` when a line scan finds a closed
 * interactive fence in the preceding turn's final AI message. This format hint can
 * differ from chat's Markdown parse when HTML or display math contains fence marks.
 * The node rejects an answer that has tool calls, has no text, was truncated, or has no
 * message ID, and returns the model's original message so the streamed ID is preserved.
 *
 * A chat model that reports no provider ID and is run without message streaming returns no
 * ID from `@langchain/core`. The node then gives the message `run-<run id>` from the model's
 * own run, which is the ID LangGraph streams such a message under.
 */
export function answerUiNode(
  model: {
    invoke(
      messages: BaseMessage[],
      config?: RunnableConfig
    ): Promise<AIMessage>;
  },
  instructions: string | ResolveInstructions | AnswerUiNodeOptions = {},
  options: { compile?: (text: string) => unknown } = {}
) {
  const configured = typeof instructions === 'object' && instructions !== null ? instructions : undefined;
  const ui = configured && (configured.ui ?? createAnswerUi());
  if (typeof instructions === 'string') checkedInstructions(instructions);
  return async (state: State, config: RunnableConfig) => {
    let input: BaseMessage[];
    if (configured && ui) {
      const prepared = ui.prepare({
        context: configured.context?.(state, config),
        selection: configured.selection?.(state, config),
        toolSelections: configured.toolSelections?.(state, config),
      });
      configured.onPrepare?.(prepared.diagnostics);
      input = answerUiMessages({ messages: state.messages, system: configured.system, prepared });
    } else {
      const prompt = typeof instructions === 'function'
        ? checkedInstructions(resolveInstructions(state.messages, instructions))
        : checkedInstructions(instructions as string);
      input = [new SystemMessage(prompt), ...state.messages];
    }
    const run = new ModelRun();
    const result = await model.invoke(
      input,
      withModelRun(config, run)
    );
    if (incomplete(result) || !result.text.trim()) {
      throw new Error(
        'Expected a complete interactive answer without tool calls'
      );
    }
    // Python's chat models always return `lc_run--<run id>` when the provider sent no ID.
    // `@langchain/core` leaves the ID undefined unless LangGraph's message stream set it to
    // `run-<run id>`, so the same ID is set here when a chat model run was observed.
    if (result.id == null && run.id !== undefined) {
      result.id = `run-${run.id}`;
      result.lc_kwargs['id'] = result.id;
    }
    // The client matches the final message to the tokens it streamed by this ID. An `lc_`
    // ID that is not an `lc_run-` ID is one LangChain generated for a message built
    // without an ID (Python does this), so it was never streamed and counts as missing.
    const id: unknown = result.id;
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      (id.startsWith('lc_') && !id.startsWith('lc_run-'))
    ) {
      throw new Error('Expected an interactive answer that keeps its message id');
    }
    // A failed compile rejects the node before the message enters graph state.
    await (configured?.compile ?? options.compile)?.(result.text);
    // Preserve the streamed message ID. Never checkpoint the format instructions.
    return { messages: [result] };
  };
}

/**
 * Compatibility alias for the LangGraph node that streams interactive answers.
 * @deprecated Use `answerUiNode`.
 */
export const intelligentUIAnswer = answerUiNode;
