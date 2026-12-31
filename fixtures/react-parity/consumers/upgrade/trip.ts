import type { Spec } from '@json-render/core';
import { staticDelivery, type Message } from '@threadplane/core';
import { createMarkdown } from '@threadplane/content/markdown';
import { row } from './contract.js';

const title: Spec = {
  root: 'title',
  elements: { title: { type: 'Text', props: { text: 'Trip' } } },
};
const message: Message = {
  id: 'reply',
  role: 'assistant',
  content: JSON.stringify(title),
  delivery: staticDelivery('reply'),
};
const markdown = createMarkdown({ ...message.delivery, content: message.content });
export const custom = row(message, markdown.getSnapshot());
markdown.dispose();
