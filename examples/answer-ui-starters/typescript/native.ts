// Loopback subset of the LangGraph API used by a text chat session.
import { randomUUID } from 'node:crypto';
import {
  AIMessage,
  ToolMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import { z } from 'zod';

const input = z.object({
  input: z.object({
    messages: z.tuple([
      z.object({
        type: z.literal('human'),
        id: z.string(),
        content: z.string(),
      }),
    ]),
  }),
});

function wire(m: BaseMessage) {
  return {
    id: m.id,
    type: m.type,
    content: m.content,
    ...(m instanceof AIMessage && { tool_calls: m.tool_calls }),
    ...(m instanceof ToolMessage && {
      tool_call_id: m.tool_call_id,
      name: m.name,
    }),
  };
}

function frame(name: string, data: unknown) {
  return 'event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n';
}

export function native(path: string, body: unknown) {
  const threadId = /^\/threads\/([^/]+)\/runs\/stream$/.exec(path)?.[1];
  if (!threadId) throw Error('Unknown route');
  const [message] = input.parse(body).input.messages;
  return {
    threadId,
    message,
    start: frame('metadata', { run_id: randomUUID(), attempt: 1 }),
    update: (messages: BaseMessage[], node: string) =>
      frame('updates', { [node]: { messages: messages.map(wire) } }),
    values: (messages: BaseMessage[]) =>
      frame('values', { messages: messages.map(wire) }),
    finish: '',
  };
}
