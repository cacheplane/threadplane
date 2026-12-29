import { createMarkdown } from '@threadplane/content/markdown';
import { createMessageParts } from '@threadplane/content/message-parts';
import { completeDelivery, streamingDelivery } from '@threadplane/core';
import { answers } from '../chat-gallery/answer-examples';

const dialogue = {
  chart: [
    'How should I spend my eight hours today?',
    'Start with **4 hours** of focused work.',
    'Drag **Review** to 4 hours to rebalance the day.',
  ],
  savings: [
    'I’ve saved $650. How long until I reach $2,500?',
    'You have **$1,850** left to save.',
    'Try **$160 a month** to reach your goal in a year.',
  ],
  compass: [
    'How does the wind affect each runway?',
    'The wind is **15 kt**, gusting to **25 kt**.',
    'Set the wind to **060°** for a headwind on runway 06 and a tailwind on 24.',
  ],
  context: [
    'Will these documents fit in a 32,000-token context window?',
    'Reserve **6,000 tokens** for the prompt and reply.',
    'The documents can use up to **26,000 tokens**.',
  ],
} as const;

export type ExampleId = Exclude<keyof typeof dialogue, 'context'>;

// Wrap the gallery snippets for the narrower code pane before parsing them.
function block(id: keyof typeof dialogue) {
  if (id === 'context') return answers.context;
  return answers[id]
    .replace(' = useState(', ' =\n    useState(')
    .replace(
      'Math.ceil((2500 - 650) / monthly)',
      'Math.ceil(\n    (2500 - 650) / monthly\n  )'
    )
    .replace('<chart kind="bar" label=', '<chart kind="bar"\n      label=')
    .replace('unit="h" total=', 'unit="h"\n      total=')
    .replace('=> setHours(all)', '=>\n        setHours(all)')
    .replace(
      '<input type="range" label=',
      '<input type="range"\n        label='
    )
    .replace('} onChange=', '}\n        onChange=')
    .replace('], [150, "15/33"]', '],\n                 [150, "15/33"]');
}

// The code pane and the browser renderer read the same assistant message.
// Only these bundled examples are authorized to run automatically.
export function projectExample(
  id: keyof typeof dialogue,
  breaks: number[] = []
) {
  const [question, before, after] = dialogue[id];
  const opening = before + '\n\n```answer-ui-v1\n';
  const source = block(id);
  const markdown = opening + source + '\n```\n\n' + after;
  const lines = source.split('\n');
  const chunks = breaks.map(
    (count) => opening + lines.slice(0, count).join('\n') + '\n'
  );
  chunks.push(markdown);

  const tracker = createMessageParts();
  const owner = createMarkdown({
    content: '',
    generation: id,
    phase: 'streaming',
  });
  try {
    const messages = chunks.map((content, index) => {
      const final = index === chunks.length - 1;
      const delivery = final
        ? completeDelivery(id, 'success')
        : streamingDelivery(id);
      owner.update({ content, generation: id, phase: delivery.phase });
      const [lead, part, tail] = tracker.update(
        owner.getSnapshot(),
        { id, role: 'assistant', content, delivery },
        true
      );
      if (
        lead?.type !== 'markdown' ||
        part?.type !== 'answer-ui' ||
        (final && (part.phase !== 'complete' || tail?.type !== 'markdown'))
      ) {
        throw new Error('Expected a mixed Answer UI message for ' + id);
      }
      return {
        before: lead.markdown,
        part,
        after: tail?.type === 'markdown' ? tail.markdown : undefined,
      };
    });
    return { question, markdown, messages };
  } finally {
    owner.dispose();
  }
}
