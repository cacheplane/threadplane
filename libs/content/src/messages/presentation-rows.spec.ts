import { describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
import { createMessageParts } from '../message-parts/index.js';
import {
  createMessageContent as createContent,
  type MessageContentOptions,
} from './index.js';

// Handed the tracker, every projection here has its parts at once;
// lazy-message-parts.spec.ts covers a projector that loads it.
const createMessageContent = (options: MessageContentOptions = {}) =>
  createContent({ parts: createMessageParts, ...options });

const fence = (source: string, close = true) =>
  '```answer-ui-v1\n' + source + (close ? '\n```' : '');
const message = (
  id: string,
  content: string,
  extra: Partial<Message> = {}
): Message =>
  Object.freeze({
    id,
    role: 'assistant',
    content,
    delivery: streamingDelivery('g1'),
    ...extra,
  });
const snapshot = (
  messages: readonly Message[],
  toolCalls: AgentSnapshot['toolCalls'] = []
): AgentSnapshot =>
  Object.freeze({
    status: 'idle',
    messages: Object.freeze([...messages]),
    toolCalls: Object.freeze([...toolCalls]),
  });
const keys = (row: { presentation: { parts: readonly { key: string }[] } }) =>
  row.presentation.parts.map((part) => part.key);

describe('createMessageContent presentation', () => {
  it('always sets presentation and no longer sets parts', () => {
    const content = createMessageContent();
    const rows = content.project(
      snapshot([
        message('u', 'Hi', { role: 'user', delivery: completeDelivery('u', 'success') }),
        message('a', `A\n\n${fence('a')}`, { delivery: completeDelivery('a', 'success') }),
        message('b', '---a2ui_JSON---[]'),
        message('c', ''),
      ])
    );
    expect(rows.map((row) => row.presentation.format)).toEqual([
      'markdown',
      'markdown',
      'a2ui',
      'pending',
    ]);
    expect(rows[1].presentation.parts).toEqual([
      { type: 'markdown', key: 'md:0', markdown: rows[1].markdown },
    ]);
    expect(rows[1].presentation.copyText).toBe(rows[1].message.content);
    for (const row of rows) {
      expect('parts' in row).toBe(false);
      expect(Object.isFrozen(row.presentation)).toBe(true);
    }
    content.dispose();
  });

  it('asks the application only about assistant messages that name the language', () => {
    const answerUi = vi.fn((asked: Message) => asked.role === 'assistant');
    const content = createMessageContent({ answerUi });
    const text = `A\n\n${fence('a')}`;
    const done = completeDelivery('g1', 'success');
    const rows = content.project(
      snapshot([
        message('u', text, { role: 'user', delivery: done }),
        message('s', text, { role: 'system', delivery: done }),
        message('t', text, { role: 'tool', toolCallId: 'c1', delivery: done }),
        message('plain', 'A\n\n```tsx\na\n```', { delivery: done }),
        message('a', text, { delivery: done }),
      ])
    );
    expect(answerUi.mock.calls.map(([asked]) => asked.id)).toEqual(['a']);
    expect(rows.map(keys)).toEqual([['md:0'], ['md:0'], ['md:0'], ['md:0'], ['md:0', '0:0']]);
    expect(rows[4].presentation.copyText).toBe('A');
    expect(rows[4].markdown.document.content).toBe(text);
    content.dispose();
  });

  it('asks again on every projection and gives a newly authorized message its parts', () => {
    let allowed = false;
    const answerUi = vi.fn(() => allowed);
    const content = createMessageContent({ answerUi });
    const text = `A\n\n${fence('a')}\n\nB`;
    const view = snapshot([message('a', text, { delivery: completeDelivery('g1', 'success') })]);
    const before = content.project(view);
    expect(keys(before[0])).toEqual(['md:0']);
    expect(before[0].presentation.copyText).toBe(text);
    expect(content.project(view)).toBe(before);
    expect(answerUi).toHaveBeenCalledTimes(2);
    allowed = true;
    const after = content.project(view);
    expect(after).not.toBe(before);
    expect(after[0]).not.toBe(before[0]);
    expect(after[0].message).toBe(before[0].message);
    expect(after[0].markdown).toBe(before[0].markdown);
    expect(keys(after[0])).toEqual(['md:0', '0:0', 'md:1']);
    expect(after[0].presentation.copyText).toBe('A\n\nB');
    expect(content.project(view)).toBe(after);
    expect(answerUi).toHaveBeenCalledTimes(4);
    content.dispose();
  });

  it('takes the parts away from a message that lost its authorization', () => {
    let allowed = true;
    const content = createMessageContent({ answerUi: () => allowed });
    const text = `A\n\n${fence('a')}\n\nB`;
    const view = snapshot([message('a', text, { delivery: completeDelivery('g1', 'success') })]);
    const before = content.project(view);
    expect(keys(before[0])).toEqual(['md:0', '0:0', 'md:1']);
    allowed = false;
    const after = content.project(view);
    expect(after[0].message).toBe(before[0].message);
    expect(after[0].presentation).toEqual({
      format: 'markdown',
      placement: 'inline',
      parts: [{ type: 'markdown', key: 'md:0', markdown: after[0].markdown }],
      surface: false,
      copyText: text,
    });
    // The same unchanged message in a new snapshot stays plain.
    expect(keys(content.project(snapshot([view.messages[0]]))[0])).toEqual(['md:0']);
    allowed = true;
    // The block comes back with the same source, so it keeps its epoch.
    expect(keys(content.project(view)[0])).toEqual(['md:0', '0:0', 'md:1']);
    content.dispose();
  });

  it('keeps one key through a block whose line could have been a closing fence', () => {
    const content = createMessageContent({ answerUi: () => true });
    const full =
      'Here:\n\n```answer-ui-v1\nconst label = [\n  `Total: ${n}`,\n].join("");\nreturn <Text>{label}</Text>;\n```\n\nDone';
    const seen = new Set<string>();
    for (let end = 1; end <= full.length; end++) {
      const [row] = content.project(snapshot([message('a', full.slice(0, end))]));
      for (const part of row.presentation.parts)
        if (part.type === 'answer-ui') seen.add(part.key);
      expect(row.presentation.copyText).toBe(full.slice(0, end));
    }
    expect([...seen]).toEqual(['0:0']);
    const [done] = content.project(
      snapshot([message('a', full, { delivery: completeDelivery('g1', 'success') })])
    );
    expect(keys(done)).toEqual(['md:0', '0:0', 'md:1']);
    expect(done.presentation.copyText).toBe('Here:\n\nDone');
    content.dispose();
  });

  it('keeps one key when complete text streams again from a prefix under a new generation', () => {
    const content = createMessageContent({ answerUi: () => true });
    const full = `Here:\n\n${fence('const a = 1;\nreturn <A />;')}\n\nDone`;
    const complete = (generation: string) =>
      content.project(
        snapshot([message('a', full, { delivery: completeDelivery(generation, 'success') })])
      )[0];
    const first = complete('g1');
    expect(keys(first)).toEqual(['md:0', '0:0', 'md:1']);
    const seen = new Set<string>();
    for (let end = full.indexOf('const a') + 1; end <= full.length; end++) {
      const [row] = content.project(
        snapshot([message('a', full.slice(0, end), { delivery: streamingDelivery('g2') })])
      );
      const blocks = row.presentation.parts.filter((part) => part.type === 'answer-ui');
      expect(blocks).toHaveLength(1);
      seen.add(blocks[0].key);
    }
    expect([...seen]).toEqual(['0:0']);
    const again = complete('g2');
    expect(keys(again)).toEqual(['md:0', '0:0', 'md:1']);
    expect(again.presentation.parts[1]).toEqual(first.presentation.parts[1]);
    content.dispose();
  });

  it('does not show the opening fence of a block that is about to start', () => {
    const content = createMessageContent({ answerUi: () => true });
    const labels = new Set<string>();
    const full = 'Here:\n\n```answer-ui-v1\nreturn 1;';
    for (let end = 1; end <= full.length; end++) {
      const [row] = content.project(snapshot([message('a', full.slice(0, end))]));
      for (const part of row.presentation.parts)
        if (part.type === 'markdown')
          for (const child of part.markdown.root?.children ?? [])
            if (child.type === 'code-block') labels.add(child.language);
    }
    // Not even the bare marks, before the first character of the language.
    expect([...labels]).toEqual([]);
    content.dispose();
  });

  it('shows a bare opening fence of a message the application did not authorize', () => {
    const [declined] = createMessageContent({ answerUi: () => false }).project(
      snapshot([message('a', 'Here:\n\n```')])
    );
    const [unasked] = createMessageContent().project(snapshot([message('a', 'Here:\n\n```')]));
    for (const row of [declined, unasked]) {
      const [part] = row.presentation.parts;
      expect(part.type === 'markdown' && part.markdown.root?.children.map((child) => child.type)).toEqual([
        'paragraph',
        'code-block',
      ]);
    }
  });

  it('shows an empty fence once its opening line has ended without a language', () => {
    const content = createMessageContent({ answerUi: () => true });
    const shown = (text: string) => {
      const [part] = content.project(snapshot([message('a', text)]))[0].presentation.parts;
      return part.type === 'markdown' ? part.markdown.root?.children.length : -1;
    };
    expect(shown('Here:\n\n```')).toBe(1);
    expect(shown('Here:\n\n``` ')).toBe(1);
    expect(shown('Here:\n\n```\n')).toBe(2);
    expect(shown('Here:\n\n```\nplain')).toBe(2);
    content.dispose();
  });

  it.each(['``` answer-ui-v1', '```\tanswer-ui-v1', '~~~  answer-ui-v1'])(
    'does not show an opening fence with space before its language: %j',
    (open) => {
      const answerUi = vi.fn(() => true);
      const content = createMessageContent({ answerUi });
      const labels = new Set<string>();
      const full = `Here:\n\n${open}\nreturn 1;`;
      for (let end = 1; end <= full.length; end++) {
        const [row] = content.project(snapshot([message('a', full.slice(0, end))]));
        for (const part of row.presentation.parts)
          if (part.type === 'markdown')
            for (const child of part.markdown.root?.children ?? [])
              if (child.type === 'code-block') labels.add(child.language);
      }
      expect([...labels]).toEqual([]);
      // Asked from the third fence mark on, when the line can first be a fence.
      const first = full.indexOf(open) + 2;
      expect(answerUi).toHaveBeenCalledTimes(full.length - first);
      content.dispose();
    }
  );

  it('leaves a message inert when the application declines it', () => {
    const content = createMessageContent({ answerUi: (asked) => asked.id === 'yes' });
    const text = fence('a');
    const rows = content.project(snapshot([message('no', text), message('yes', text)]));
    expect(rows.map(keys)).toEqual([['md:0'], ['0:0']]);
    content.dispose();
  });

  it('hosts blocks on tool-bearing messages and on messages with other blocks', () => {
    const content = createMessageContent({ answerUi: () => true });
    const call = Object.freeze({ id: 'c1', name: 'lookup', args: {}, status: 'running' as const });
    const rows = content.project(
      snapshot(
        [
          message('a', fence('a'), {
            toolCallIds: ['c1'],
            blocks: [
              { type: 'text', text: fence('a') },
              { type: 'image', url: 'https://example.test/a.png' },
            ] as unknown as Message['blocks'],
            delivery: completeDelivery('g1', 'success'),
          }),
        ],
        [call]
      )
    );
    expect(rows[0].presentation.parts).toEqual([
      { type: 'answer-ui', key: '0:0', index: 0, position: 0, epoch: 0, source: 'a', phase: 'complete' },
    ]);
    content.dispose();
  });

  it('keeps a finished block and its part when the run is stopped, and after a reload', () => {
    const text = `Intro\n\n${fence('a')}\n\nMiddle\n\n${fence('b').slice(0, -4)}`;
    const content = createMessageContent({ answerUi: () => true });
    const live = content.project(snapshot([message('a', text)]))[0];
    const stopped = content.project(
      snapshot([message('a', text, { delivery: completeDelivery('g1', 'aborted') })])
    )[0];
    expect(keys(stopped)).toEqual(keys(live));
    expect(stopped.presentation.parts[1]).toMatchObject({ key: '0:0', source: 'a', phase: 'complete' });
    expect(stopped.presentation.parts[3]).toMatchObject({ phase: 'incomplete', reason: 'unclosed' });
    // Copy takes the prose, without either block.
    expect(stopped.presentation.copyText).toBe('Intro\n\nMiddle');
    // The saved thread says how the reply ended, under the message's own ID.
    const saved = snapshot([message('a', text, { delivery: completeDelivery('a', 'aborted') })]);
    expect(content.project(saved)[0].presentation.parts[1]).toBe(stopped.presentation.parts[1]);
    const opened = createMessageContent({ answerUi: () => true, parts: createMessageParts });
    expect(opened.project(saved)[0].presentation).toMatchObject({
      copyText: stopped.presentation.copyText,
      parts: [{}, { phase: 'complete' }, {}, { phase: 'incomplete', reason: 'unclosed' }],
    });
    content.dispose();
    opened.dispose();
  });

  it('keeps an answer whose run is stopped or fails in a later step', () => {
    for (const outcome of ['aborted', 'error', 'interrupted'] as const) {
      const content = createMessageContent({ answerUi: () => true });
      const first = message('a', fence('a'), { toolCallIds: ['c1'] });
      const call = Object.freeze({ id: 'c1', name: 'lookup', args: {}, status: 'running' as const });
      const live = content.project(snapshot([first], [call]))[0];
      const ended = completeDelivery('g1', outcome);
      const rows = content.project(
        snapshot(
          [
            { ...first, delivery: ended },
            message('b', fence('b').slice(0, -4), { delivery: ended }),
          ],
          [call]
        )
      );
      expect(rows[0].presentation.parts).toMatchObject([{ key: '0:0', phase: 'complete' }]);
      expect(keys(rows[0])).toEqual(keys(live));
      expect(rows[1].presentation.parts).toMatchObject([
        { phase: 'incomplete', reason: 'unclosed' },
      ]);
      content.dispose();
    }
  });

  it('keeps part identity across a stream, a reload and a correction', () => {
    const content = createMessageContent({ answerUi: () => true });
    const text = `Intro\n\n${fence('a')}\n\nEnd`;
    const live = content.project(snapshot([message('a', text.slice(0, -1))]))[0];
    const more = content.project(snapshot([message('a', text)]))[0];
    expect(more).not.toBe(live);
    expect(more.presentation.parts[1]).toBe(live.presentation.parts[1]);
    const done = content.project(
      snapshot([message('a', text, { delivery: completeDelivery('run', 'success') })])
    )[0];
    expect(keys(done)).toEqual(['md:0', '0:0', 'md:1']);
    const reloaded = content.project(
      snapshot([message('a', text, { delivery: completeDelivery('a', 'success') })])
    )[0];
    expect(reloaded.presentation.parts[1]).toBe(done.presentation.parts[1]);
    const corrected = content.project(
      snapshot([
        message('a', text.replace('\na\n', '\nb\n'), {
          delivery: completeDelivery('a', 'success'),
        }),
      ])
    )[0];
    expect(keys(corrected)).toEqual(['md:0', '0:1', 'md:1']);
  });

  it('keeps the presentation when only tool calls changed', () => {
    const content = createMessageContent({ answerUi: () => true });
    const a = message('a', fence('a'), { toolCallIds: ['c1'] });
    const running = Object.freeze({ id: 'c1', name: 'lookup', args: {}, status: 'running' as const });
    const complete = Object.freeze({ ...running, status: 'complete' as const, result: 'ok' });
    const before = content.project(snapshot([a], [running]))[0];
    const after = content.project(snapshot([a], [complete]))[0];
    expect(after).not.toBe(before);
    expect(after.presentation).toBe(before.presentation);
  });

  it('starts a returning message from a new tracker', () => {
    const content = createMessageContent({ answerUi: () => true });
    content.project(snapshot([message('a', fence('a'))]));
    content.project(snapshot([]));
    const rows = content.project(snapshot([message('a', fence('b'))]));
    expect(keys(rows[0])).toEqual(['0:0']);
    content.dispose();
  });
});
