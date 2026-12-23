import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { conversationState } from './conversation-state.js';

interface Case {
  name: string;
  messages: Record<string, unknown>[];
  options: { last?: number; maxChars?: number };
  expected: unknown[];
}

const { cases } = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL('../../../../../fixtures/decisions/conversation-state.json', import.meta.url)
    ),
    'utf8'
  )
) as { cases: Case[] };

/** Turns a fixture dict into a LangChain message instance where it has a kind. */
function toInstance(dict: Record<string, unknown>): unknown {
  const content = dict['content'] as string;
  switch (dict['type']) {
    case 'human':
      return new HumanMessage({ content });
    case 'ai':
      return new AIMessage({
        content,
        tool_calls: ((dict['tool_calls'] as Record<string, unknown>[] | undefined) ?? []).map(
          (c) => ({ ...c, type: 'tool_call' as const })
        ) as never,
      });
    case 'tool':
      return new ToolMessage({ content, tool_call_id: 'call' });
    case 'system':
      return new SystemMessage({ content });
    default:
      return dict;
  }
}

describe('conversationState', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s (plain dicts)', (_n, c) => {
    expect(conversationState(c.messages, c.options)).toEqual(c.expected);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s (LangChain instances)', (_n, c) => {
    expect(conversationState(c.messages.map(toInstance), c.options)).toEqual(c.expected);
  });

  it('output always fits the cap', () => {
    for (const c of cases) {
      const maxChars = c.options.maxChars ?? 16000;
      expect(JSON.stringify(conversationState(c.messages, c.options)).length).toBeLessThanOrEqual(
        maxChars
      );
    }
  });

  it('fits every cap from 2 up to the full size for a mixed conversation', () => {
    const messages = [
      { type: 'human', content: 'héllo 😀 wörld 😀 😀' },
      {
        type: 'ai',
        content: 'sure 😀',
        tool_calls: [{ name: 'lookup', args: { q: 'a "quoted" \\ value 😀' } }],
      },
      { type: 'tool', content: 'result\nwith newline 😀😀😀' },
    ];
    const full = JSON.stringify(conversationState(messages)).length;
    for (let maxChars = 2; maxChars <= full; maxChars += 1) {
      const out = conversationState(messages, { maxChars });
      expect(JSON.stringify(out).length).toBeLessThanOrEqual(maxChars);
      for (const m of out) expect(m.content).not.toMatch(/[\ud800-\udbff]…$/);
    }
  });

  it('measures the cap in UTF-16 code units', () => {
    // 😀 is two code units, so this content is 4 units long.
    const out = conversationState([{ type: 'human', content: '😀😀' }], { maxChars: 33 });
    // 30 units of framing leaves 3: one emoji (2) and the ellipsis (1).
    expect(out).toEqual([{ role: 'user', content: '😀…' }]);
  });

  it('returns nothing when last is zero', () => {
    expect(conversationState([{ type: 'human', content: 'x' }], { last: 0 })).toEqual([]);
  });

  it('reads every case in the shared fixture', () => {
    expect(cases.length).toBeGreaterThanOrEqual(13);
  });

  it('never throws on a BigInt or cyclic tool-call argument', () => {
    const cyclic: Record<string, unknown> = { x: 1 };
    cyclic['self'] = cyclic;
    const throwing = {
      toJSON() {
        throw new Error('no');
      },
    };
    for (const args of [{ big: 10n ** 30n }, cyclic, { nested: [cyclic] }, throwing]) {
      const messages = [{ type: 'ai', content: '', tool_calls: [{ name: 'n', args }] }];
      const out = conversationState(messages);
      expect(out).toEqual([{ role: 'assistant', content: '', toolCalls: [{ name: 'n', args }] }]);
      expect(out[0].toolCalls?.[0].args).toBe(args);
      expect(conversationState(messages, { maxChars: 40 })).toEqual([
        { role: 'assistant', content: '' },
      ]);
    }
  });

  it('measures a BigInt as its decimal string and a cycle as a placeholder', () => {
    const cyclic: Record<string, unknown> = { x: 1 };
    cyclic['self'] = cyclic;
    const shared = { k: 1 };
    const cases: [unknown, string][] = [
      [{ b: 12n }, '{"b":"12"}'],
      [cyclic, '{"x":1,"self":"[Circular]"}'],
      // A repeated reference that is not a cycle is spelled out each time.
      [{ a: shared, b: [shared, 5n] }, '{"a":{"k":1},"b":[{"k":1},"5"]}'],
    ];
    for (const [args, spelled] of cases) {
      const frame = `[{"role":"assistant","content":"","toolCalls":[{"name":"n","args":${spelled}}]}]`;
      const messages = [{ type: 'ai', content: '', tool_calls: [{ name: 'n', args }] }];
      expect(conversationState(messages, { maxChars: frame.length })[0].toolCalls).toBeDefined();
      expect(conversationState(messages, { maxChars: frame.length - 1 })[0].toolCalls).toBeUndefined();
    }
  });

  it('cuts a 10,000,000-character tool result as it cuts the first 16,001 characters', () => {
    const big = 'x'.repeat(10_000_000);
    const started = performance.now();
    const out = conversationState([
      { type: 'human', content: 'q' },
      { type: 'tool', content: big },
    ]);
    const elapsed = performance.now() - started;
    expect(out).toEqual(
      conversationState([{ type: 'tool', content: big.slice(0, 16_001) }])
    );
    expect(out[0].content).toHaveLength(15_970);
    expect(elapsed).toBeLessThan(250);
  });
});
