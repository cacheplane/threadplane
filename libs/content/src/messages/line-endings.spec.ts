import { describe, expect, it } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type Message,
} from '@threadplane/core';
import { createMessageParts } from '../message-parts/index.js';
import { createMessageContent, type MessageContentOptions } from './index.js';

// An answer with both kinds of fence. Whatever ends its lines, and wherever a
// stream is cut, it has the parts the same answer has with line feeds.
const answer = [
  'Before.',
  '',
  '```js',
  'first();',
  '',
  'second();',
  '```',
  '',
  '```threadplane-ui-v1',
  'const a = 1;',
  '',
  '<A />',
  '```',
  '~~~threadplane-ui-v1',
  '<B />',
  '~~~',
  'After.',
].join('\n');
const lf = (text: string) => text.replace(/\r\n?/g, '\n');

const project = (options: MessageContentOptions) => {
  const content = createMessageContent({ interactive: () => true, ...options });
  return (text: string, streaming: boolean) => {
    const [{ presentation, markdown }] = content.project({
      status: 'running',
      messages: [
        {
          id: 'a',
          role: 'assistant',
          content: text,
          delivery: streaming ? streamingDelivery('g') : completeDelivery('g', 'success'),
        } as Message,
      ],
      toolCalls: [],
    });
    expect(markdown.document.content).toBe(text);
    return {
      format: presentation.format,
      parts: presentation.parts.map((part) => {
        if (part.type !== 'markdown') return part;
        // The nodes alone: the document keeps the text as it was sent.
        const nodes = part.markdown.root?.children ?? [];
        return { type: part.type, key: part.key, nodes: JSON.parse(JSON.stringify(nodes)) };
      }),
      copyText: lf(presentation.copyText),
    };
  };
};

describe.each([
  ['LF', '\n'],
  ['CRLF', '\r\n'],
  ['a lone CR', '\r'],
])('an answer whose lines end in %s', (_name, eol) => {
  const text = answer.replaceAll('\n', eol);

  it('has both blocks, the code between them and prose to copy', () => {
    const { parts, copyText } = project({ parts: createMessageParts })(text, false);
    expect(parts).toMatchObject([
      { type: 'markdown', key: 'md:0' },
      { type: 'interactive', key: '0:0', source: 'const a = 1;\n\n<A />', phase: 'complete' },
      { type: 'interactive', key: '1:0', source: '<B />', phase: 'complete' },
      { type: 'markdown', key: 'md:2' },
    ]);
    expect(parts[0]).toMatchObject({
      nodes: [
        { type: 'paragraph' },
        { type: 'code-block', language: 'js', text: 'first();\n\nsecond();' },
      ],
    });
    expect(copyText).toBe(
      'Before.\n\n```js\nfirst();\n\nsecond();\n```\n\nAfter.'
    );
  });

  // Withheld is what a projector shows until the tracker has loaded.
  it.each([
    ['tracked', { parts: createMessageParts }],
    ['withheld', {}],
  ])('has the parts of the line feed answer at every character (%s)', (_mode, options) => {
    const own = project(options);
    const reference = project(options);
    for (let end = 1; end <= text.length; end++) {
      const seen = text.slice(0, end);
      expect(own(seen, true), JSON.stringify(seen)).toEqual(reference(lf(seen), true));
    }
    expect(own(text, false)).toEqual(reference(lf(text), false));
  });

  it('has them when it is cut in two anywhere, between a CR and its LF included', () => {
    for (let at = 1; at < text.length; at++) {
      const own = project({ parts: createMessageParts });
      own(text.slice(0, at), true);
      const reference = project({ parts: createMessageParts });
      reference(lf(text.slice(0, at)), true);
      expect(own(text, false), `cut at ${at}`).toEqual(reference(lf(text), false));
    }
  });
});
