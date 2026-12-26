import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { CallbackManager } from '@langchain/core/callbacks/manager';
import {
  SystemMessage,
  type AIMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';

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

/**
 * Experimental final node for a dedicated interactive answer route. Use an unbound model.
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
  instructions: string,
  options: { compile?: (text: string) => unknown } = {}
) {
  if (!instructions.trim())
    throw new Error('Missing interactive answer instructions');
  return async (state: { messages: BaseMessage[] }, config: RunnableConfig) => {
    const run = new ModelRun();
    const result = await model.invoke(
      [new SystemMessage(instructions), ...state.messages],
      withModelRun(config, run)
    );
    const metadata = result.response_metadata ?? {};
    // Providers report truncation under different keys, so every key is read. A normal or
    // empty value under one never hides a truncating value under another.
    const truncated = REASON_KEYS.some((key) => {
      const reason: unknown = metadata[key];
      return typeof reason === 'string' && TRUNCATED.includes(reason.toLowerCase());
    });
    if (
      result.tool_calls?.length ||
      result.invalid_tool_calls?.length ||
      !result.text.trim() ||
      truncated ||
      metadata['status'] === 'incomplete' ||
      metadata['incomplete_details'] != null
    ) {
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
    await options.compile?.(result.text);
    // Preserve the streamed message ID. Never checkpoint the format instructions.
    return { messages: [result] };
  };
}

/** @deprecated Renamed to `answerUiNode`. */
export const intelligentUIAnswer = answerUiNode;
