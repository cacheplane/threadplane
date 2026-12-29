import { createMarkdown } from '@threadplane/content/markdown';
import { createMessageParts } from '@threadplane/content/message-parts';
import { staticDelivery } from '@threadplane/core';
import { COFFEE_REPLY } from '../src/lib/quickstart-answer';

function projectReply() {
  const id = 'coffee-order';
  const delivery = staticDelivery(id);
  const content = COFFEE_REPLY;
  const owner = createMarkdown({ content, ...delivery });
  try {
    // Only the bundled reply is authorized to run in this preview.
    const [intro, block] = createMessageParts().update(
      owner.getSnapshot(),
      { id, role: 'assistant', content, delivery },
      true
    );
    if (
      intro?.type !== 'markdown' ||
      block?.type !== 'answer-ui' ||
      block.phase !== 'complete'
    ) {
      throw new Error('Expected Markdown and a complete coffee calculator.');
    }
    return { markdown: intro.markdown, block };
  } finally {
    owner.dispose();
  }
}

export const reply = projectReply();
