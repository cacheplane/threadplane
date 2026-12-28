// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assert, expect, onTestFinished, test, vi } from 'vitest';
import { localSources } from '../eval/local-sources';
import type { Thread } from '../eval/matrix.mjs';
import { local } from '../eval/reference/local.mjs';
import type { ViewItem } from './api';
import { compileMessage } from './compiler-api';
import { validateFrame } from './protocol';
import { createRuntime } from './runtime';
import { createAnswerUiView } from './view/dom';

const engine = await createRuntime();

// Check the actual open answers through the compiler, guest and renderer.
// Source-heavy examples take the raw data straight from the reader's question.
function questions(area: string, id: string) {
  const path = resolve(import.meta.dirname, '../eval/matrix', area + '.json');
  const { threads } = JSON.parse(readFileSync(path, 'utf8')) as {
    threads: Thread[];
  };
  const thread = threads.find((t) => t.id === id);
  assert.isDefined(thread);
  return thread.turns.map((q) => q.say);
}

function open(id: string, turn: number, tag: ViewItem['tag']) {
  const [programs] = compileMessage(local[id][turn - 1]);
  const guest = engine.open();
  try {
    const frame = validateFrame(programs.map((p) => guest.install(p)).at(-1));
    const item = frame.nodes
      .flatMap((n) => (n.type === 'view' ? n.items : []))
      .find((p) => p.tag === tag);
    if (!item) throw Error('Missing ' + tag + ' in ' + id + ' turn ' + turn);
    const host = document.body.appendChild(document.createElement('div'));
    const view = createAnswerUiView(host);
    onTestFinished(() => {
      view.destroy();
      host.remove();
    });
    view.render(
      frame,
      () => {
        throw Error('Unexpected guest action');
      },
      { sources: localSources }
    );
    const el = host.querySelector<HTMLElement>(
      '[data-primitive="' + tag + '"]'
    );
    assert.isNotNull(el);
    const text = (selector: string) =>
      Array.from(el.querySelectorAll(selector), (node) => node.textContent);
    const status = () => text('[role=status]')[0];
    return { el, item, text, status };
  } finally {
    guest.dispose();
  }
}

test('join totals can agree despite one duplicate and one missing plot', () => {
  for (const [turn, original, joined, counted] of [
    [1, 14, 21, 14],
    [2, 16, 23, 16],
    [3, 16, 16, 9],
  ]) {
    const { el, text, status } = open('sample-tags', turn, 'lineage');
    expect(text('.lineage-totals b')).toEqual([
      String(original),
      String(joined),
    ]);
    expect(status()).toContain('P1 contributes 7 twice');
    if (turn === 2)
      expect(status()).toContain('distinct matched amounts gives 9');
    if (turn === 3) expect(status()).toContain('P2 has no match');
    Array.from(el.querySelectorAll('button'))
      .find((b) => b.textContent === 'Once per matched key')
      ?.click();
    expect(text('.lineage-totals b')[1]).toBe(String(counted));
  }
});

test('a second valid algebra method and a fresh blank exercise keep the requested inputs', () => {
  const original = '3(x + 4) = 30';
  const cases = [
    [original, '3x + 4 = 30', /3 also multiplies the 4/],
    [original, 'x + 4 = 10', /^Equivalent/],
    ['(x - 1)/3 = 0.2', '', /Enter/],
  ] as const;
  cases.forEach(([start, line, feedback], i) => {
    const { el, text, status } = open('linear-practice', i + 1, 'equation');
    expect(text('.equation-original')).toEqual([start]);
    expect(el.querySelector('input')?.value).toBe(line);
    expect(status()).toMatch(feedback);
    expect(el.textContent).not.toContain('x = 6');
  });
});

test('the original import log survives every replacement, including string status and null payload', () => {
  const questionsAsked = questions('programming/run-checks', 'retry-order');
  const [baseline, ...replacements] = questionsAsked
    .flatMap((q) => q.match(/\[\[.*?\]\]/g) ?? [])
    .map((s) => JSON.parse(s));
  ['body.kept · 9 → 8', 'status · 200 → "200"', 'body.kept · 9 → null'].forEach(
    (change, i) => {
      const { item, status } = open('retry-order', i + 1, 'traces');
      expect(item.before).toEqual(baseline);
      expect(item.after).toEqual(replacements[i]);
      expect(status()).toContain(change);
    }
  );
});

test('the selected text keeps the original whitespace, dates and owner positions', () => {
  const prompts = questions('writing/revision-review', 'release-edits');
  const previews = [
    'Draft ready for review.\n\nPreview Friday. Publish Monday.\nOwner\tLee\n',
    'Draft ready.\n\nPreview Friday. Publish Monday.\nOwner\tJo\n',
    'Review\tJo\nPublish\tSam\n',
  ];
  previews.forEach((preview, i) => {
    const { el, text } = open('release-edits', i + 1, 'edits');
    expect(text('pre')).toEqual([preview]);
    const edits = el.querySelectorAll('input');
    expect(edits).toHaveLength(2);
    edits.forEach((box) => box.click());
    const original = /```\n([\s\S]*?)```/.exec(prompts[i === 2 ? 2 : 0])?.[1];
    expect(text('pre')).toEqual([original]);
  });
});

test('capture revisions, region order and geometry control which proofs can be aligned', () => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = () => 'blob:fixture';
      static override revokeObjectURL = () => undefined;
    }
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const title = ['Headline', 8, 8, 84, 20],
    link = ['Read more', 50, 72, 40, 12];
  for (const turn of [1, 2, 3]) {
    const { el, item, status } = open('capture-review', turn, 'regions');
    expect(item.before).toBe('newsletter@1');
    expect(item.after).toBe(turn === 3 ? 'newsletter@3' : 'newsletter@2');
    expect(item.boxes).toEqual(turn === 1 ? [title, link] : [link, title]);
    expect(status()).toContain(turn === 1 ? 'Headline' : 'Read more');
    expect(el.querySelectorAll('input[type=range]')).toHaveLength(
      turn === 3 ? 0 : 1
    );
    if (turn === 3) expect(status()).toMatch(/geometry differs/i);
  }
});

test('the first hexagon has alternating sides and the final cut starts on a triangle', () => {
  const cases = [
    [1.25, /0.25√2 and 0.75√2/],
    [1.5, /Regular hexagon.*0.5√2/],
    [2, /triangle.*√2/],
  ] as const;
  cases.forEach(([offset, result], i) => {
    const { el, status } = open('cube-slice', i + 1, 'slice');
    expect(el.querySelector('input')?.valueAsNumber).toBe(offset);
    expect(status()).toMatch(result);
  });
});

test('the limit changes before the list bound and switching to drop reverses the witness', () => {
  const cases = [
    ['Take', '2', '3', '3 of 15', 'Record 3', 'No records'],
    ['Take', '3', '3', 'Agree on all 15', 'Records 2, 3', 'Records 2, 3'],
    ['Drop', '2', '4', '12 of 31', 'No records', 'Record 3'],
  ];
  cases.forEach(([operation, limit, length, coverage, first, last], i) => {
    const { el, status, text } = open('prefix-order', i + 1, 'counterexample');
    expect(Array.from(el.querySelectorAll('select'), (s) => s.value)).toEqual([
      operation,
      limit,
      length,
    ]);
    expect(status()).toContain(coverage);
    expect(text('dd')).toEqual([first, last]);
  });
});

test('the archived pin fixture stays fixed when changing the skip count', () => {
  const { el, text } = open('archived-pins', 3, 'counterexample');
  expect(text('dd')).toEqual(['No records', 'Record 3']);
  const limit = el.querySelector<HTMLSelectElement>('select[aria-label="Limit"]');
  assert.isNotNull(limit);
  limit.value = '1';
  limit.dispatchEvent(new Event('change'));
  expect(text('dd')).toEqual(['Record 3', 'Records 2, 3']);
});

test('the shorter booking restores six planned demos and keeps three resets', () => {
  const cases = [
    [60, 4, 12, 12, '10.5'],
    [66, 4, 12, 12, '12'],
    [60, 6, 8, 15, '6.5'],
  ] as const;
  cases.forEach(([total, demos, planned, questions, duration], i) => {
    const { el, status } = open('event-budget', i + 1, 'balance');
    expect(
      Array.from(el.querySelectorAll('input'), (f) => f.valueAsNumber)
    ).toEqual([total, demos, planned, 3, 2, 1, questions]);
    expect(status()).toContain('Demos · ' + duration + ' min each');
    if (i === 0) expect(status()).toContain('42 ÷ 4 = 21/2');
    if (i === 2) {
      expect(status()).toContain('39 ÷ 6 = 13/2');
      const solve = el.querySelector('select');
      assert.isNotNull(solve);
      solve.value = 'None';
      solve.dispatchEvent(new Event('change'));
      expect(status()).toContain('9 min over');
    }
  });
});
