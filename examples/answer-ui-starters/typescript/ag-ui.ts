import { EventSchema, RunAgentInputSchema } from '@ag-ui/core/schemas';
import { EventEncoder } from '@ag-ui/encoder';
import {
  AIMessage,
  ToolMessage,
  type BaseMessage,
} from '@langchain/core/messages';

const encoder = new EventEncoder();
const frame = (event: unknown) => encoder.encodeSSE(EventSchema.parse(event));

function update(message: BaseMessage) {
  const messageId = message.id;
  if (message instanceof ToolMessage) {
    return frame({
      type: 'TOOL_CALL_RESULT',
      messageId,
      toolCallId: message.tool_call_id,
      role: 'tool',
      content: message.text,
    });
  }
  if (message instanceof AIMessage && message.tool_calls?.length) {
    return message.tool_calls
      .map(({ id: toolCallId, name, args }) =>
        [
          frame({
            type: 'TOOL_CALL_START',
            parentMessageId: messageId,
            toolCallId,
            toolCallName: name,
          }),
          frame({
            type: 'TOOL_CALL_ARGS',
            toolCallId,
            delta: JSON.stringify(args),
          }),
          frame({ type: 'TOOL_CALL_END', toolCallId }),
        ].join('')
      )
      .join('');
  }
  return [
    frame({ type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' }),
    frame({ type: 'TEXT_MESSAGE_CONTENT', messageId, delta: message.text }),
    frame({ type: 'TEXT_MESSAGE_END', messageId }),
  ].join('');
}

export function agUi(path: string, body: unknown) {
  if (path !== '/agent') throw Error('Unknown route');
  const { threadId, runId, messages } = RunAgentInputSchema.parse(body);
  const last = messages.at(-1);
  if (last?.role !== 'user' || typeof last.content !== 'string')
    throw Error('Expected text');
  return {
    threadId,
    message: { id: last.id, content: last.content },
    start: frame({ type: 'RUN_STARTED', threadId, runId }),
    update: (messages: BaseMessage[]) => messages.map(update).join(''),
    values: () => '',
    finish: frame({ type: 'RUN_FINISHED', threadId, runId }),
  };
}
