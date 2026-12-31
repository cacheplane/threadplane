import { describe, expect, it } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type Message,
  type MessageDelivery,
} from '@threadplane/core';
import { createMarkdown } from '../markdown/index.js';
import { createMessageParts } from '../message-parts/index.js';
import { presentMessage } from './index.js';

const fence = (source: string, close = true, mark = '```') =>
  `${mark}answer-ui-v1\n${source}${close ? `\n${mark}` : ''}`;
const done = completeDelivery('g1', 'success');

function present(
  content: string,
  delivery: MessageDelivery = done,
  { role = 'assistant' as Message['role'], tracked = false } = {}
) {
  const owner = createMarkdown({
    generation: delivery.generation,
    phase: delivery.phase,
    content,
  });
  const markdown = owner.getSnapshot();
  const message: Message = { id: 'm', role, content, delivery };
  const presentation = presentMessage(
    message,
    markdown,
    tracked ? createMessageParts() : undefined
  );
  owner.dispose();
  return { presentation, markdown };
}
const spec = '{"root":"a","elements":{"a":{"type":"Card"}}}';

describe('presentMessage', () => {
  it('presents plain Markdown inline with the whole snapshot', () => {
    const { presentation, markdown } = present('Hello');
    expect(presentation).toEqual({
      format: 'markdown',
      placement: 'inline',
      parts: [{ type: 'markdown', key: 'md:0', markdown }],
      surface: false,
      copyText: 'Hello',
    });
    expect(Object.isFrozen(presentation)).toBe(true);
    expect(Object.isFrozen(presentation.parts)).toBe(true);
  });

  it('is pending with no parts while a prefix is undecided', () => {
    for (const content of ['', '  ', '---', '---a2ui'])
      expect(present(content, streamingDelivery('g1')).presentation).toEqual({
        format: 'pending',
        placement: 'inline',
        parts: [],
        surface: false,
        copyText: content,
      });
    expect(present('---').presentation.format).toBe('markdown');
    expect(present('').presentation.parts).toHaveLength(1);
  });

  it('presents JSON Render as one message surface', () => {
    expect(present('{"root"', streamingDelivery('g1')).presentation).toEqual({
      format: 'json-render',
      placement: 'message',
      parts: [
        { type: 'json-render', key: 'json-render', source: '{"root"', settled: false },
      ],
      surface: true,
      copyText: '{"root"',
    });
    expect(present(spec).presentation).toEqual({
      format: 'json-render',
      placement: 'message',
      parts: [{ type: 'json-render', key: 'json-render', source: spec, settled: true }],
      surface: true,
      copyText: spec,
    });
  });

  it('keeps a complete spec that does not parse as an unsettled candidate without a surface', () => {
    for (const content of ['{"root":"a","elements":{"a":{"type":"Ca', `${spec}\n\nThere it is.`])
      expect(present(content).presentation).toEqual({
        format: 'json-render',
        placement: 'message',
        parts: [{ type: 'json-render', key: 'json-render', source: content, settled: false }],
        surface: false,
        copyText: content,
      });
  });

  it('demotes completed non-spec JSON and brace-led prose to Markdown with actions', () => {
    for (const content of ['{"answer":42}', '{"root":"a","elements":{"a":{}}}'])
      expect(present(content).presentation).toMatchObject({
        format: 'markdown',
        placement: 'inline',
        surface: false,
        copyText: content,
      });
    for (const delivery of [streamingDelivery('g1'), done])
      expect(present('{name} said hello', delivery).presentation).toMatchObject({
        format: 'markdown',
        placement: 'inline',
        surface: false,
      });
  });

  it('presents A2UI as one message surface with the text after the marker', () => {
    const content = '---a2ui_JSON---[{"x":1}]';
    for (const delivery of [streamingDelivery('g1'), done])
      expect(present(content, delivery).presentation).toEqual({
        format: 'a2ui',
        placement: 'message',
        parts: [{ type: 'a2ui', key: 'a2ui', source: '[{"x":1}]' }],
        surface: true,
        copyText: content,
      });
  });

  it('presents every message the assistant did not write as plain Markdown', () => {
    for (const role of ['user', 'system', 'tool'] as const)
      for (const delivery of [streamingDelivery('g1'), done])
        for (const content of [
          spec,
          '{"root"',
          '---a2ui_JSON---[]',
          '---a2ui',
          '',
          `A\n\n${fence('a')}`,
        ])
          for (const tracked of [false, true]) {
            const { presentation, markdown } = present(content, delivery, { role, tracked });
            expect(presentation).toEqual({
              format: 'markdown',
              placement: 'inline',
              parts: [{ type: 'markdown', key: 'md:0', markdown }],
              surface: false,
              copyText: content,
            });
            expect(presentation.parts[0].type === 'markdown' && presentation.parts[0].markdown).toBe(markdown);
          }
  });

  it('leaves fences inert without a tracker', () => {
    const content = `A\n\n${fence('a')}`;
    const { presentation } = present(content);
    expect(presentation.parts.map((part) => part.type)).toEqual(['markdown']);
    expect(presentation.copyText).toBe(content);
  });

  it('presents a mixed answer inline, keeps actions and copies prose only', () => {
    const content = `Intro\n\n${fence('const a = 1;\n\n<A />')}\n\nMiddle\n\n${fence('b', true, '~~~')}\n\nEnd\n`;
    const { presentation } = present(content, done, { tracked: true });
    expect(presentation.format).toBe('markdown');
    expect(presentation.placement).toBe('inline');
    expect(presentation.surface).toBe(false);
    expect(presentation.parts.map((part) => part.key)).toEqual([
      'md:0', '0:0', 'md:1', '1:0', 'md:2',
    ]);
    expect(presentation.copyText).toBe('Intro\n\nMiddle\n\nEnd\n');
  });

  it.each(['\r\n', '\r'])('matches fences and copies prose with %j line endings', (eol) => {
    const source = 'first\nsecond';
    const content = `Before\n\n${fence(source)}\n\nAfter`.replaceAll('\n', eol);
    const { presentation, markdown } = present(content, done, { tracked: true });
    expect(markdown.document.content).toBe(content);
    expect(presentation.parts[1]).toMatchObject({
      type: 'answer-ui', phase: 'complete', source,
    });
    expect(presentation.copyText).toBe('Before\n\nAfter');
    expect(present(content).presentation.copyText).toBe(content);
  });

  it('copies prose around a block that holds a line with a long run of spaces', () => {
    const content = `Before\n\n${fence(`<p>\n# a${' '.repeat(5_000)}b\n</p>`)}\n\nAfter`;
    const { presentation } = present(content, done, { tracked: true });
    expect(presentation.parts.map((part) => part.type)).toEqual(['markdown', 'answer-ui', 'markdown']);
    expect(presentation.copyText).toBe('Before\n\nAfter');
  });

  it('copies prose around a leading, trailing or lone block', () => {
    expect(present(`${fence('a')}\n\nAfter`, done, { tracked: true }).presentation.copyText).toBe('After');
    expect(present(`Before\n\n${fence('a')}`, done, { tracked: true }).presentation.copyText).toBe('Before');
    expect(present(fence('a'), done, { tracked: true }).presentation.copyText).toBe('');
    expect(present(`Before\n${fence('')}\nAfter`, done, { tracked: true }).presentation.copyText).toBe('Before\n\nAfter');
  });

  it('asks the tracker for the prose, and keeps the raw content when it has none', () => {
    const content = `Before\n\n${fence('a')}\n\nAfter`;
    const owner = createMarkdown({ generation: done.generation, phase: done.phase, content });
    const message: Message = { id: 'm', role: 'assistant', content, delivery: done };
    const tracker = createMessageParts();
    const asked: string[] = [];
    const own = presentMessage(message, owner.getSnapshot(), {
      update: tracker.update,
      prose: (text, parts) => {
        asked.push(`${text.length}:${parts.map((part) => part.key).join()}`);
        return 'Mine';
      },
    });
    expect(own.copyText).toBe('Mine');
    expect(asked).toEqual([`${content.length}:0:0`]);
    const none = presentMessage(message, owner.getSnapshot(), { update: tracker.update });
    expect(none.parts.map((part) => part.key)).toEqual(['md:0', '0:0', 'md:1']);
    expect(none.copyText).toBe(content);
    owner.dispose();
  });

  it('copies prose around a block padded with empty lines', () => {
    const content = 'Before\n\n```answer-ui-v1\n\n\na\n\n\n ```  \n\nAfter';
    const { presentation } = present(content, done, { tracked: true });
    expect(presentation.parts.map((part) => part.key)).toEqual(['md:0', '0:0', 'md:1']);
    expect(presentation.copyText).toBe('Before\n\nAfter');
  });

  it.each(['~~~', '````', '~~~~~'])('copies examples in %s and removes only the real block', (outer) => {
    for (const source of ['x', 'a']) {
      const quoted = `${outer}md\n${fence(source)}\n${outer}`;
      const cut = quoted.slice(0, -outer.length);
      const stopped = present(cut, completeDelivery('g1', 'error'), { tracked: true }).presentation;
      expect(stopped.parts.map((part) => part.type)).toEqual(['markdown']);
      expect(stopped.copyText).toBe(cut);
      const content = `${quoted}\n\nText\n\n${fence('a')}\n\nEnd`;
      const { presentation } = present(content, done, { tracked: true });
      expect(presentation.parts.map((part) => part.key)).toEqual(['md:0', '0:0', 'md:1']);
      expect(presentation.copyText).toBe(`${quoted}\n\nText\n\nEnd`);
    }
  });

  it('keeps an example after a hidden fence in Copy, including if interrupted', () => {
    const example = ['<!--', '~~~js', '-->', '', '~~~~', fence('a'), '~~~~'].join('\n');
    for (const delivery of [done, streamingDelivery('g1'), completeDelivery('g1', 'error')]) {
      const content = delivery === done ? example : example.slice(0, -4);
      const { presentation } = present(content, delivery, { tracked: true });
      expect(presentation.parts.map((part) => part.type)).toEqual(['markdown']);
      expect(presentation.copyText).toBe(content);
    }
    const mixed = present(fence('a') + '\n\n' + example, done, { tracked: true }).presentation;
    expect(mixed.parts.map((part) => part.type)).toEqual(['answer-ui', 'markdown']);
    expect(mixed.copyText).toBe(example);
  });

  it('still locates and removes real blocks after ordinary HTML', () => {
    const html = '<!-- use ```` for examples -->\n\n<div>\ncontent\n</div>';
    const { presentation } = present(html + '\n\n' + fence('a'), done, { tracked: true });
    expect(presentation.parts.map((part) => part.type)).toEqual(['markdown', 'answer-ui']);
    expect(presentation.copyText).toBe(html);
  });

  it('removes a block past the limit and a failed block from Copy', () => {
    const content = `${Array.from({ length: 5 }, (_, i) => fence(`b${i}`)).join('\n\n')}\n\nEnd`;
    expect(present(content, done, { tracked: true }).presentation.copyText).toBe('End');
    expect(
      present(`A\n\n${fence('a')}\n\nB`, completeDelivery('g1', 'error'), { tracked: true })
        .presentation.copyText
    ).toBe('A\n\nB');
  });

  it('copies the raw content while the message is streaming', () => {
    for (const content of [`Intro\n\n${fence('a', false)}`, `Intro\n\n${fence('a')}\n\nEnd`]) {
      const { presentation } = present(content, streamingDelivery('g1'), { tracked: true });
      expect(presentation.parts.map((part) => part.key)).toContain('0:0');
      expect(presentation.copyText).toBe(content);
    }
  });

  it('removes an unclosed block through the end of the content', () => {
    const unclosed = `Intro\n\n${fence('a\n\nb', false)}\n`;
    const { presentation } = present(unclosed, done, { tracked: true });
    expect(presentation.parts.map((part) => part.key)).toEqual(['md:0', '0:0']);
    expect(presentation.copyText).toBe('Intro');
    const mixed = `${fence('a')}\n\nText\n\n${fence('b', false)}`;
    expect(present(mixed, done, { tracked: true }).presentation.copyText).toBe('Text');
    expect(
      present(mixed, completeDelivery('g1', 'paused'), { tracked: true }).presentation.copyText
    ).toBe('Text');
  });

  it('leaves an indented fence in place as ordinary code', () => {
    const indented = 'Intro\n\n ```answer-ui-v1\n a\n ```\n\nEnd';
    const { presentation } = present(indented, done, { tracked: true });
    expect(presentation.parts.map((part) => part.key)).toEqual(['md:0']);
    expect(presentation.copyText).toBe(indented);
    const both = `${indented}\n\n${fence(' a')}\n\nLast`;
    expect(present(both, done, { tracked: true }).presentation.copyText).toBe(`${indented}\n\nLast`);
  });

  it('keeps the raw content when a block cannot be located', () => {
    // The parts describe a block that the message content does not hold.
    const located = `Intro\n\n${fence('a')}\n\nEnd`;
    const owner = createMarkdown({ generation: 'g1', phase: 'complete', content: located });
    for (const content of ['Intro\n\nEnd', `Intro\n\n${fence('b')}\n\nEnd`, `Intro\n\n ${fence('a')}\n\nEnd`]) {
      const presentation = presentMessage(
        { id: 'm', role: 'assistant', content, delivery: done },
        owner.getSnapshot(),
        createMessageParts()
      );
      expect(presentation.parts.map((part) => part.key)).toEqual(['md:0', '0:0', 'md:1']);
      expect(presentation.copyText).toBe(content);
    }
    // One block of two missing keeps everything.
    const two = createMarkdown({
      generation: 'g1',
      phase: 'complete',
      content: `${fence('a')}\n\nText\n\n${fence('b')}`,
    });
    const content = `${fence('a')}\n\nText`;
    expect(
      presentMessage(
        { id: 'm', role: 'assistant', content, delivery: done },
        two.getSnapshot(),
        createMessageParts()
      ).copyText
    ).toBe(content);
    owner.dispose();
    two.dispose();
  });

  it.each([
    // An indented code line, an empty fence, then the real block.
    '\t```answer-ui-v1\na\n```\n```\n```answer-ui-v1\na\n```\nafter',
  ])('never copies the real block while dropping other text: %j', (content) => {
    const { presentation, markdown } = present(content, done, { tracked: true });
    const blocks = presentation.parts.filter((part) => part.type === 'answer-ui');
    expect(blocks).toHaveLength(1);
    const { copyText } = presentation;
    if (copyText !== content) {
      // Whatever was removed was the real block and nothing else.
      const owner = createMarkdown({ generation: 'c', phase: 'complete', content: copyText });
      const left = presentMessage(
        { id: 'c', role: 'assistant', content: copyText, delivery: done },
        owner.getSnapshot(),
        createMessageParts()
      );
      expect(left.parts.filter((part) => part.type === 'answer-ui')).toHaveLength(0);
      const kept = (root: typeof markdown.root) =>
        (root?.children ?? []).filter((_, index) => index !== blocks[0].position).length;
      expect(owner.getSnapshot().root?.children.length).toBe(kept(markdown.root));
      owner.dispose();
    }
    expect(copyText).toContain('after');
    expect(copyText).toContain(content.slice(0, content.indexOf('\n```\n') + 4));
  });

  // The scan counts a fence inside an HTML block and the parser does not, so
  // the message has no interactive block and Copy is the raw content.
  it.each([
    '<div>\n  ```answer-ui-v1\na\n  ```\n</div>\n\n```answer-ui-v1\na\n```',
    '<div>\n```answer-ui-v1\na\n```\n</div>\n\n ```answer-ui-v1\na\n ```',
    '<div>\n```answer-ui-v1\nP1\n```\n</div>\n\n ```answer-ui-v1\nP1\n ```\n\nafter',
    '<div>\n```answer-ui-v1\na\n```\n</div>\n\n```answer-ui-v1\na\n```\nafter',
  ])('presents a look-alike fence inside an HTML block as plain Markdown: %j', (content) => {
    for (const delivery of [done, streamingDelivery('g1'), completeDelivery('g1', 'error')]) {
      const { presentation, markdown } = present(content, delivery, { tracked: true });
      expect(presentation.parts).toEqual([{ type: 'markdown', key: 'md:0', markdown }]);
      expect(presentation.copyText).toBe(content);
    }
  });

  it('copies the first reviewer input without its real block', () => {
    const content = '\t```answer-ui-v1\na\n```\n```\n```answer-ui-v1\na\n```\nafter';
    expect(present(content, done, { tracked: true }).presentation.copyText).toBe(
      '\t```answer-ui-v1\na\n```\n```\n\nafter'
    );
  });
});
