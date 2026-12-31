import type { Message } from '@threadplane/core';
import type { MarkdownSnapshot } from '@threadplane/content/markdown';
import { presentMessage, type MessageRow } from '@threadplane/content/messages';
import type { SessionOptions } from '@threadplane/langgraph';
import type { SessionCommonOptions } from '@threadplane/ag-ui';
import { a2uiRendererCapabilities } from './renderer.js';

export const negotiation = {
  a2uiRendererCapabilities: a2uiRendererCapabilities(),
} satisfies Partial<SessionOptions> & SessionCommonOptions;

export function row(message: Message, markdown: MarkdownSnapshot): MessageRow {
  return {
    id: message.id,
    role: message.role,
    message,
    markdown,
    toolCalls: [],
    presentation: presentMessage(message, markdown),
  };
}
