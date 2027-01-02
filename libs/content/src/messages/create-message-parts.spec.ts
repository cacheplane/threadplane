import { describe, expect, it } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type Message,
  type MessageDelivery,
} from '@threadplane/core';
import { createMarkdown } from '../markdown/index.js';
import type { MarkdownSnapshot } from '../markdown/index.js';
import { createMessageParts } from '../message-parts/index.js';
import type { AnswerUiPart, MessagePart } from './index.js';

const fence = (source: string, close = true) =>
  '```answer-ui-v1\n' + source + (close ? '\n```' : '');

function harness(role: Message['role'] = 'assistant') {
  const parts = createMessageParts();
  const owner = createMarkdown(
    { generation: 'g1', phase: 'streaming', content: '' },
    { violationPolicy: 'rebuild' }
  );
  let message: Message | undefined;
  return {
    parts,
    snapshot: (): MarkdownSnapshot => owner.getSnapshot(),
    message: () => message as Message,
    update(
      content: string,
      delivery: MessageDelivery = streamingDelivery('g1'),
      authorized = true
    ) {
      owner.update({
        generation: delivery.generation,
        phase: delivery.phase,
        content,
      });
      message = Object.freeze({ id: 'm', role, content, delivery });
      return parts.update(owner.getSnapshot(), message, authorized);
    },
  };
}
const answerUi = (parts: readonly MessagePart[]) =>
  parts.filter((part): part is AnswerUiPart => part.type === 'answer-ui');
const shape = (parts: readonly MessagePart[]) =>
  parts.map((part) =>
    part.type === 'answer-ui'
      ? `${part.key}=${part.phase}${part.reason ? `(${part.reason})` : ''}`
      : part.key
  );
const prose = (part: MessagePart | undefined) =>
  part?.type === 'markdown' ? part.markdown.root?.children.length : undefined;

// This project has no Node types.
declare const process: {
  cpuUsage(from?: object): { user: number; system: number };
};

describe('createMessageParts', () => {
  it('reads a long line before a block once while the block arrives', () => {
    const h = harness();
    const before = '```\n' + ' '.repeat(45_000) + '\n```\n\n';
    const lines = Array.from({ length: 200 }, (_, at) => `line ${at}`);
    h.update(before);
    const from = process.cpuUsage();
    let parts: readonly MessagePart[] = [];
    for (let at = 1; at <= lines.length; at++)
      parts = h.update(before + fence(lines.slice(0, at).join('\n'), false));
    const { user, system } = process.cpuUsage(from);
    expect(answerUi(parts)).toHaveLength(1);
    expect((user + system) / 1000).toBeLessThan(1_000);
  });

  it('returns one Markdown part holding the snapshot when there is no block', () => {
    const h = harness();
    const parts = h.update('Hello **there**');
    expect(parts).toEqual([
      { type: 'markdown', key: 'md:0', markdown: h.snapshot() },
    ]);
    expect(parts[0].type === 'markdown' && parts[0].markdown).toBe(h.snapshot());
    expect(Object.isFrozen(parts)).toBe(true);
    expect(Object.isFrozen(parts[0])).toBe(true);
  });

  it('keeps unauthorized and ineligible messages as one Markdown part', () => {
    const content = `A\n\n${fence('a')}`;
    expect(shape(harness().update(content, completeDelivery('g1', 'success'), false))).toEqual(['md:0']);
    for (const role of ['user', 'system', 'tool'] as const)
      expect(shape(harness(role).update(content, completeDelivery('g1', 'success')))).toEqual(['md:0']);
  });

  it('orders Markdown slices and blocks with stable keys through a stream', () => {
    const h = harness();
    const full = `Intro\n\n${fence('const a = 1;')}\n\nMiddle\n\n${fence('const b = 2;')}\n\nEnd`;
    const seen = new Set<string>();
    const sources = new Map<string, string>();
    for (let end = 1; end <= full.length; end++) {
      const parts = h.update(full.slice(0, end));
      expect(new Set(parts.map((part) => part.key)).size).toBe(parts.length);
      for (const part of answerUi(parts)) {
        expect(part.key).toBe(`${part.index}:${part.epoch}`);
        expect(part.epoch).toBe(0);
        expect(part.source.startsWith(sources.get(part.key) ?? '')).toBe(true);
        sources.set(part.key, part.source);
      }
      seen.add(shape(parts).join(' '));
    }
    expect([...seen]).toEqual([
      'md:0',
      'md:0 0:0=streaming',
      'md:0 0:0=closed',
      'md:0 0:0=closed md:1',
      'md:0 0:0=closed md:1 1:0=streaming',
      'md:0 0:0=closed md:1 1:0=closed',
      'md:0 0:0=closed md:1 1:0=closed md:2',
    ]);
    const done = h.update(full, completeDelivery('g1', 'success'));
    expect(shape(done)).toEqual([
      'md:0',
      '0:0=complete',
      'md:1',
      '1:0=complete',
      'md:2',
    ]);
    expect(answerUi(done).map((part) => part.source)).toEqual([
      'const a = 1;',
      'const b = 2;',
    ]);
    expect(done.map(prose)).toEqual([1, undefined, 1, undefined, 1]);
    for (const part of done) {
      expect(Object.isFrozen(part)).toBe(true);
      if (part.type === 'markdown')
        expect(part.markdown.document).toBe(h.snapshot().document);
    }
  });

  it('numbers Markdown slices by the blocks before them', () => {
    const h = harness();
    expect(shape(h.update(`${fence('a')}\n\n${fence('b')}\n\nEnd`))).toEqual([
      '0:0=closed',
      '1:0=closed',
      'md:2',
    ]);
  });

  it('returns the same objects when nothing changed', () => {
    const h = harness();
    const content = `Intro\n\n${fence('a')}\n\nEnd`;
    const first = h.update(content, completeDelivery('g1', 'success'));
    const again = h.parts.update(h.snapshot(), h.message(), true);
    expect(again).toBe(first);
    const renamed = h.parts.update(
      h.snapshot(),
      { ...h.message(), name: 'other' },
      true
    );
    expect(renamed).toBe(first);
  });

  it('keeps an unchanged block object while later content streams', () => {
    const h = harness();
    const first = h.update(`Intro\n\n${fence('a')}\n\nEn`);
    const next = h.update(`Intro\n\n${fence('a')}\n\nEnd of it`);
    expect(next).not.toBe(first);
    expect(next[1]).toBe(first[1]);
    // The leading slice holds the same nodes, so it is the same part.
    expect(next[0]).toBe(first[0]);
    expect(next[2]).not.toBe(first[2]);
    expect(next[2].key).toBe('md:1');
  });

  it('keeps the epoch for identical text under a new generation', () => {
    const h = harness();
    const content = `Intro\n\n${fence('a')}\n\nEnd`;
    const live = h.update(content, completeDelivery('run-1', 'success'));
    const restored = h.update(content, completeDelivery('m', 'success'));
    expect(shape(restored)).toEqual(shape(live));
    expect(restored[1]).toBe(live[1]);
  });

  it('keeps the epoch while the parser withholds a possible closing line', () => {
    const h = harness();
    const open = '```answer-ui-v1\nconst label = [\n  ';
    const sources = [open, open + '`', open + '`T'].map(
      (content) => answerUi(h.update(content))[0]
    );
    expect(sources.map((part) => part.source)).toEqual([
      'const label = [\n  ',
      'const label = [',
      'const label = [\n  `T',
    ]);
    expect(sources.map((part) => part.key)).toEqual(['0:0', '0:0', '0:0']);
  });

  it('bumps the epoch when closing drops lines already sent to the renderer', () => {
    const h = harness();
    h.update(fence('AAA\nBBB\nCCC', false));
    // A replay can shorten the current snapshot before the fence closes.
    expect(shape(h.update(fence('AAA', false)))).toEqual(['0:0=streaming']);
    expect(shape(h.update(fence('AAA') + '\n'))).toEqual(['0:1=closed']);
    expect(shape(h.update(fence('AAA'), completeDelivery('g2', 'success'))))
      .toEqual(['0:1=complete']);
  });

  it('keeps the epoch when the same text replays from a prefix under a new generation', () => {
    const h = harness();
    const full = `Intro\n\n${fence('const a = 1;\nreturn <A />;')}\n\nEnd`;
    const done = h.update(full, completeDelivery('g1', 'success'));
    const keys = new Set<string>();
    for (let end = full.indexOf('const a') + 3; end <= full.length; end++)
      for (const part of answerUi(h.update(full.slice(0, end), streamingDelivery('g2'))))
        keys.add(part.key);
    expect([...keys]).toEqual(['0:0']);
    const again = h.update(full, completeDelivery('g2', 'success'));
    expect(shape(again)).toEqual(shape(done));
    expect(again[1]).toEqual(done[1]);
  });

  it('bumps the epoch when a source is replaced, and that of later blocks still arriving', () => {
    const h = harness();
    h.update(`${fence('const a = 1;')}\n\n${fence('const b = 2;')}\n\n${fence('c', false)}`);
    const corrected = h.update(
      `${fence('const a = 1;')}\n\n${fence('const b = 3;')}\n\n${fence('c')}`,
      completeDelivery('g2', 'success')
    );
    expect(shape(corrected)).toEqual(['0:0=complete', '1:1=complete', '2:1=complete']);
    expect(answerUi(corrected).map((part) => part.epoch)).toEqual([0, 1, 1]);
  });

  it('bumps the epoch when a finished block arrives finished with less', () => {
    const h = harness();
    const answer = (a: string) => `${fence(a)}\n\n${fence('b')}\n\nEnd`;
    const full = 'const a = 1;\nrender(a)';
    h.update(answer(full));
    expect(shape(h.update(answer('const a = 1;')))).toEqual([
      '0:1=closed',
      '1:0=closed',
      'md:2',
    ]);
    expect(
      shape(h.update(answer('const a'), completeDelivery('g1', 'success')))
    ).toEqual(['0:2=complete', '1:0=complete', 'md:2']);
    // The replay of a stream comes from a prefix as well, and is not finished.
    const replayed = harness();
    const text = answer('const a = `\n```js`;\nrender(a)');
    replayed.update(text, completeDelivery('g1', 'success'));
    for (let end = 0; end <= text.length; end++)
      for (const part of answerUi(
        replayed.update(text.slice(0, end), streamingDelivery('g2'))
      ))
        expect(part.epoch).toBe(0);
  });

  it('replaces one corrected block and keeps the finished ones around it', () => {
    const h = harness();
    const answer = (b: string) =>
      `Intro\n\n${fence('const a = 1;')}\n\nThen\n\n${fence(b)}\n\nAnd\n\n${fence('c')}\n\nEnd`;
    const before = answerUi(h.update(answer('const b = ;')));
    // The run is still going, so the message has not completed.
    const after = answerUi(h.update(answer('const b = 2;')));
    expect(shape(after)).toEqual(['0:0=closed', '1:1=closed', '2:0=closed']);
    expect(after[0]).toBe(before[0]);
    expect(after[2]).toBe(before[2]);
    // A later block that did change is another block.
    const both = h.update(answer('const b = 3;').replace(fence('c'), fence('d')));
    expect(shape(answerUi(both))).toEqual(['0:0=closed', '1:2=closed', '2:1=closed']);
  });

  it('bumps the epoch when a finished block grows', () => {
    const h = harness();
    expect(shape(h.update(`${fence('const a = 1;')}\n`))).toEqual(['0:0=closed']);
    expect(shape(h.update(`${fence('const a = 1;\nconst b = 2;')}\n`))).toEqual(['0:1=closed']);
    const done = harness();
    done.update(fence('a'), completeDelivery('g1', 'success'));
    expect(shape(done.update(fence('ab'), completeDelivery('g1', 'success')))).toEqual([
      '0:1=complete',
    ]);
  });

  it('bumps the epoch when a finished block grows past the source it finished with', () => {
    // The longest source of the epoch is longer than the one it closed with.
    const h = harness();
    const open = '```answer-ui-v1\n';
    expect(shape(h.update(open + 'AAA\nBBB'))).toEqual(['0:0=streaming']);
    expect(shape(h.update(open + 'AAA\n```\n\ntail'))).toEqual(['0:0=closed', 'md:1']);
    const grown = h.update(open + 'AAA\nBBB\n```\n\ntail');
    expect(shape(grown)).toEqual(['0:1=closed', 'md:1']);
    expect(answerUi(grown)[0].source).toBe('AAA\nBBB');
  });

  it('bumps the epoch when a failed block changes', () => {
    const h = harness();
    const content = `Text\n\n${fence('const a', false)}`;
    h.update(content);
    const failed = h.update(content, completeDelivery('g1', 'error'));
    expect(shape(failed)).toEqual(['md:0', '0:0=incomplete(unclosed)']);
    // The same snapshot again is the same part.
    expect(h.update(content, completeDelivery('g1', 'error'))).toBe(failed);
    // A retry that extends the failed source is a new epoch, not the old one.
    expect(shape(h.update(content + ' = 1;', streamingDelivery('g2')))).toEqual([
      'md:0',
      '0:1=streaming',
    ]);
    const phase = harness();
    phase.update(content, completeDelivery('g1', 'success'));
    expect(shape(phase.update(content, streamingDelivery('g2')))).toEqual([
      'md:0',
      '0:1=streaming',
    ]);
  });

  it('compares a block that disappears and comes back instead of bumping it', () => {
    // Different text is a new epoch by the ordinary rule.
    const h = harness();
    h.update(fence('const a = 1;'), completeDelivery('g1', 'success'));
    expect(shape(h.update('', streamingDelivery('g2')))).toEqual(['md:0']);
    expect(shape(h.update(fence('let', false), streamingDelivery('g2')))).toEqual([
      '0:1=streaming',
    ]);
    expect(shape(h.update(fence('let b', false), streamingDelivery('g2')))).toEqual([
      '0:1=streaming',
    ]);
    // Identical text keeps its epoch, and the part is the same object.
    const same = harness();
    const [before] = same.update(fence('const a = 1;'), completeDelivery('g1', 'success'));
    same.update('', streamingDelivery('g2'));
    const [after] = same.update(fence('const a = 1;'), completeDelivery('g2', 'success'));
    expect(after).toBe(before);
    // A finished block that comes back longer is a new epoch.
    const grown = harness();
    grown.update(fence('a'), completeDelivery('g1', 'success'));
    grown.update('', streamingDelivery('g2'));
    expect(shape(grown.update(fence('ab', false), streamingDelivery('g2')))).toEqual([
      '0:1=streaming',
    ]);
  });

  it('keeps one key when complete text replays from an empty prefix under a new generation', () => {
    const h = harness();
    const full = `Intro\n\n${fence('const a = 1;\nreturn <A />;')}\n\nMiddle\n\n${fence('b')}\n\nEnd`;
    const done = h.update(full, completeDelivery('g1', 'success'));
    expect(shape(done)).toEqual(['md:0', '0:0=complete', 'md:1', '1:0=complete', 'md:2']);
    const keys = new Set<string>();
    let absent = 0;
    for (let end = 0; end <= full.length; end++) {
      const blocks = answerUi(h.update(full.slice(0, end), streamingDelivery('g2')));
      if (!blocks.length) absent++;
      for (const part of blocks) keys.add(part.key);
    }
    // While the block is absent there is simply no part.
    expect(absent).toBeGreaterThan(0);
    expect([...keys]).toEqual(['0:0', '1:0']);
    const again = h.update(full, completeDelivery('g2', 'success'));
    expect(shape(again)).toEqual(shape(done));
    expect(again[1]).toEqual(done[1]);
    expect(again[3]).toEqual(done[3]);
  });

  it('keeps the epoch when a message is de-authorised and authorised again', () => {
    // Pinned: the source is unchanged, so the ordinary rule keeps the epoch.
    const revoked = harness();
    const [before] = revoked.update(`${fence('a')}\n`);
    expect(shape([before])).toEqual(['0:0=closed']);
    expect(shape(revoked.update(`${fence('a')}\n`, streamingDelivery('g1'), false))).toEqual(['md:0']);
    expect(revoked.update(`${fence('a')}\n`)[0]).toBe(before);
    // Text that changed while it was not authorised is compared the same way.
    revoked.update(`${fence('b')}\n`, streamingDelivery('g1'), false);
    expect(shape(revoked.update(`${fence('b')}\n`))).toEqual(['0:1=closed']);
  });

  it('never resets an epoch for the life of the tracker', () => {
    const h = harness();
    const epochs: number[] = [];
    for (const source of ['a', 'b', 'c', 'b', 'a'])
      epochs.push(answerUi(h.update(fence(source)))[0].epoch);
    expect(epochs).toEqual([0, 1, 2, 3, 4]);
  });

  it('reports the root child position of each block', () => {
    const h = harness();
    const parts = h.update(`Intro\n\n${fence('a')}\n\nOne\n\nTwo\n\n${fence('b')}`);
    expect(answerUi(parts).map((part) => part.position)).toEqual([1, 4]);
    const moved = h.update(`Intro\n\nMore\n\n${fence('a')}\n\nOne\n\nTwo\n\n${fence('b')}`, completeDelivery('g2', 'success'));
    expect(answerUi(moved).map((part) => [part.key, part.position])).toEqual([
      ['0:0', 2],
      ['1:0', 5],
    ]);
  });

  it('reuses a Markdown slice whose children did not change', () => {
    const h = harness();
    const first = h.update(`Intro\n\n${fence('a')}\n\nMiddle\n\n${fence('b', false)}`);
    const next = h.update(`Intro\n\n${fence('a')}\n\nMiddle\n\n${fence('b more', false)}`);
    expect(shape(next)).toEqual(['md:0', '0:0=closed', 'md:1', '1:0=streaming']);
    expect(next).not.toBe(first);
    expect(next[0]).toBe(first[0]);
    expect(next[1]).toBe(first[1]);
    expect(next[2]).toBe(first[2]);
    expect(next[3]).not.toBe(first[3]);
    // A new definition changes the document's maps, so the slices are new.
    const defined = h.update(
      `Intro\n\n${fence('a')}\n\nMiddle\n\n${fence('b more')}\n\n[x]: https://example.test`
    );
    expect(defined[0]).not.toBe(next[0]);
    expect(defined[0].key).toBe('md:0');
    expect(defined[1]).toBe(next[1]);
  });

  it('hides the opening fence of a block until its source arrives', () => {
    const h = harness();
    const seen: string[] = [];
    const visible = new Set<string>();
    const full = 'Here:\n\n```answer-ui-v1\nreturn 1;\n```\n';
    for (let end = 1; end <= full.length; end++) {
      const parts = h.update(full.slice(0, end));
      for (const part of parts)
        if (part.type === 'markdown')
          for (const child of part.markdown.root?.children ?? [])
            if (child.type === 'code-block') visible.add(child.language);
      const line = shape(parts).join(' ');
      if (seen.at(-1) !== line) seen.push(line);
    }
    // Not even the bare marks show, before a language starts.
    expect([...visible]).toEqual([]);
    expect(seen).toEqual(['md:0', 'md:0 0:0=streaming', 'md:0 0:0=closed']);
  });

  it('hides nothing but a trailing, empty, still-streaming prefix of the tag', () => {
    const languages = (
      content: string,
      authorized = true,
      delivery: MessageDelivery = streamingDelivery('g1')
    ) =>
      harness()
        .update(content, delivery, authorized)
        .flatMap((part) =>
          part.type === 'markdown'
            ? (part.markdown.root?.children ?? []).map((child) =>
                child.type === 'code-block' ? child.language : child.type
              )
            : [part.key]
        );
    expect(languages('A\n\n```answer')).toEqual(['paragraph']);
    // The bare marks: the info string has not started, so it may be the tag.
    expect(languages('A\n\n```')).toEqual(['paragraph']);
    expect(languages('A\n\n~~~ ')).toEqual(['paragraph']);
    expect(languages('```')).toEqual([]);
    // Its line ended without a language, so it is an ordinary code block.
    expect(languages('A\n\n```\n')).toEqual(['paragraph', '']);
    expect(languages('A\n\n```\ncode')).toEqual(['paragraph', '']);
    // Never for a message that is not authorized, or one that has finished.
    expect(languages('A\n\n```', false)).toEqual(['paragraph', '']);
    expect(languages('A\n\n```', true, completeDelivery('g1', 'success'))).toEqual(['paragraph', '']);
    expect(languages('A\n\n```answer-ui-v1\n')).toEqual(['paragraph']);
    expect(languages('```ans')).toEqual([]);
    expect(harness().update('```ans')).toHaveLength(1);
    expect(languages(`${fence('a')}\n\n~~~answer`)).toEqual(['0:0']);
    expect(languages('A\n\n```answer', false)).toEqual(['paragraph', 'answer']);
    expect(languages('A\n\n```answers')).toEqual(['paragraph', 'answers']);
    expect(languages('A\n\n```tsx')).toEqual(['paragraph', 'tsx']);
    expect(languages('A\n\n```answer\nx')).toEqual(['paragraph', 'answer']);
    expect(languages('A\n\n```answer', true, completeDelivery('g1', 'success'))).toEqual([
      'paragraph',
      'answer',
    ]);
    expect(languages('```answer\n```\n\nA\n')).toEqual(['answer', 'paragraph']);
  });

  it('reports an unclosed fence at completion and keeps its neighbours', () => {
    const h = harness();
    const parts = h.update(
      `${fence('a')}\n\nText\n\n${fence('b', false)}`,
      completeDelivery('g1', 'success')
    );
    expect(shape(parts)).toEqual([
      '0:0=complete',
      'md:1',
      '1:0=incomplete(unclosed)',
    ]);
  });

  describe.each(['error', 'aborted', 'interrupted'] as const)(
    'a message that ended %s',
    (outcome) => {
      const ended = completeDelivery('g1', outcome);

      it('keeps its finished blocks and fails the one that was cut off', () => {
        const h = harness();
        const content = `${fence('a')}\n\nText\n\n${fence('b', false)}`;
        const live = h.update(content);
        expect(shape(live)).toEqual(['0:0=closed', 'md:1', '1:0=streaming']);
        expect(shape(h.update(content, ended))).toEqual([
          '0:0=complete',
          'md:1',
          '1:0=incomplete(unclosed)',
        ]);
      });

      it('keeps three of four blocks when the last is cut off', () => {
        const h = harness();
        const content = [fence('a'), fence('b'), fence('c'), fence('d', false)].join('\n\n');
        expect(shape(h.update(content))).toEqual([
          '0:0=closed', '1:0=closed', '2:0=closed', '3:0=streaming',
        ]);
        expect(shape(h.update(content, ended))).toEqual([
          '0:0=complete', '1:0=complete', '2:0=complete', '3:0=incomplete(unclosed)',
        ]);
      });

      it('finishes a block as a successful end does', () => {
        // The answer was written whole; what failed or was stopped came later.
        for (const content of [`Text\n\n${fence('a')}`, `${fence('a')}\n\nText\n`]) {
          const h = harness();
          h.update(content);
          const failed = h.update(content, ended);
          const done = harness();
          done.update(content);
          expect(answerUi(failed)).toEqual(
            answerUi(done.update(content, completeDelivery('g1', 'success')))
          );
          expect('reason' in answerUi(failed)[0]).toBe(false);
        }
      });

      it('gives a reloaded copy the same blocks and the live one the same part', () => {
        const content = `${fence('a')}\n\n${fence('b', false)}`;
        const h = harness();
        h.update(content);
        const live = h.update(content, ended);
        // History reads the message back under a generation of its own.
        const saved = completeDelivery('m', outcome);
        expect(h.update(content, saved)[0]).toBe(live[0]);
        expect(harness().update(content, saved)).toEqual(live);
      });

      it('keeps the key of a finished block when a retry writes it again', () => {
        const h = harness();
        const content = fence('const a = 1;');
        const [stopped] = h.update(content, ended);
        for (let end = content.indexOf('\n') + 2; end <= content.length; end++)
          for (const part of h.update(content.slice(0, end), streamingDelivery('g2')))
            if (part.type === 'answer-ui') expect(part.key).toBe('0:0');
        expect(h.update(content, completeDelivery('g2', 'success'))[0]).toEqual(stopped);
        // Other source is another block.
        expect(
          shape(h.update(fence('const b = 2;'), completeDelivery('g3', 'success')))
        ).toEqual(['0:1=complete']);
      });

      it('takes a block for finished once three marks of its last line arrived', () => {
        // Stopped at any character: with a longer fence, spaces after it or no
        // line end, the source is whole from the third mark on and not before.
        for (const close of ['\n```', '\n`````', '\n``` \n', '\n~~~~']) {
          const open = close.includes('~') ? '~~~answer-ui-v1\n' : '```answer-ui-v1\n';
          const whole = open + 'const a = 1;';
          for (let cut = 0; cut <= close.length; cut++) {
            const h = harness();
            h.update(whole);
            const [part] = answerUi(h.update(whole + close.slice(0, cut), ended));
            expect([cut, part.phase, part.reason]).toEqual(
              cut >= 4 ? [cut, 'complete', undefined] : [cut, 'incomplete', 'unclosed']
            );
            expect(part.key).toBe('0:0');
            if (cut >= 4) expect(part.source).toBe('const a = 1;');
          }
        }
      });

      it('fails a block whose marks turned out to be more source', () => {
        // Three marks look like the end until the line goes on.
        const h = harness();
        h.update(fence('a'));
        const [part] = answerUi(h.update(fence('a') + 'x', ended));
        expect([part.phase, part.reason]).toEqual(['incomplete', 'unclosed']);
      });
    }
  );

  it('treats a paused delivery like a successful one', () => {
    const h = harness();
    const content = `${fence('a')}\n\nText\n\n${fence('b', false)}`;
    h.update(content);
    expect(shape(h.update(content, completeDelivery('g1', 'paused')))).toEqual([
      '0:0=complete',
      'md:1',
      '1:0=incomplete(unclosed)',
    ]);
  });

  it('limits the fifth block only', () => {
    const h = harness();
    const content = Array.from({ length: 5 }, (_, i) => fence(`b${i}`)).join('\n\nText\n\n');
    expect(shape(h.update(content))).toEqual([
      '0:0=closed', 'md:1', '1:0=closed', 'md:2', '2:0=closed', 'md:3',
      '3:0=closed', 'md:4', '4:0=incomplete(limit)',
    ]);
    expect(shape(h.update(content, completeDelivery('g1', 'success')))).toEqual([
      '0:0=complete', 'md:1', '1:0=complete', 'md:2', '2:0=complete', 'md:3',
      '3:0=complete', 'md:4', '4:0=incomplete(limit)',
    ]);
    expect(
      shape(h.update(content, completeDelivery('g1', 'error'))).at(-1)
    ).toBe('4:0=incomplete(limit)');
  });

  it('keeps one key for a fifth block streamed character by character', () => {
    const h = harness();
    const head = Array.from({ length: 4 }, (_, i) => fence(`b${i}`)).join('\n\n') + '\n\n';
    const full = head + fence('const e = 5;\nreturn <E />;') + '\n\nEnd';
    const seen = new Set<string>();
    for (let end = head.length; end <= full.length; end++)
      for (const part of answerUi(h.update(full.slice(0, end))))
        if (part.index === 4) seen.add(`${part.key}=${part.phase}(${part.reason})`);
    expect([...seen]).toEqual(['4:0=incomplete(limit)']);
    expect(
      shape(h.update(full, completeDelivery('g1', 'success'))).filter((key) => key.startsWith('4:'))
    ).toEqual(['4:0=incomplete(limit)']);
  });

  it('keeps one key for a block of an over-long message while it streams', () => {
    const h = harness();
    const head = `${'x'.repeat(65536)}\n\n`;
    const full = head + fence('const a = 1;');
    const seen = new Set<string>();
    for (let end = head.length; end <= full.length; end++)
      for (const part of answerUi(h.update(full.slice(0, end))))
        seen.add(`${part.key}=${part.phase}(${part.reason})`);
    expect([...seen]).toEqual(['0:0=incomplete(limit)']);
  });

  it('still bumps a block over the limit whose source is replaced', () => {
    const h = harness();
    const head = Array.from({ length: 4 }, (_, i) => fence(`b${i}`)).join('\n\n') + '\n\n';
    h.update(head + fence('one'));
    expect(shape(h.update(head + fence('two'))).at(-1)).toBe('4:1=incomplete(limit)');
  });

  it('limits every block of an over-long message and keeps the prose', () => {
    const h = harness();
    const parts = h.update(
      `${fence('a')}\n\n${'x'.repeat(65536)}`,
      completeDelivery('g1', 'success')
    );
    expect(shape(parts)).toEqual(['0:0=incomplete(limit)', 'md:1']);
  });

  it('omits reason unless the block is incomplete', () => {
    const h = harness();
    const [part] = h.update(fence('a'), completeDelivery('g1', 'success'));
    expect(part).toEqual({
      type: 'answer-ui',
      key: '0:0',
      index: 0,
      position: 0,
      epoch: 0,
      source: 'a',
      phase: 'complete',
    });
    expect('reason' in part).toBe(false);
  });
});
