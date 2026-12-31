import type { Message } from '@threadplane/core';
import type { MarkdownSnapshot } from '@threadplane/content/markdown';
import type { MessageRow } from '@threadplane/content/messages';
import type { SessionOptions } from '@threadplane/langgraph';
import type { SessionCommonOptions } from '@threadplane/ag-ui';
import { a2uiClientCapabilities } from './renderer.js';

// Angular 0.4.0 also types inlineCatalogs as unknown[]. Both adapters accept
// plain values, so this Basic-only client sends just its catalog IDs.
const { supportedCatalogIds } = a2uiClientCapabilities();
export const negotiation = {
  a2uiClientCapabilities: { supportedCatalogIds },
} satisfies Partial<SessionOptions> & SessionCommonOptions;

export function row(message: Message, markdown: MarkdownSnapshot): MessageRow {
  return { id: message.id, role: message.role, message, markdown, toolCalls: [] };
}
