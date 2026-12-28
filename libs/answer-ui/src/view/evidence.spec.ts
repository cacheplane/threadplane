// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import type { AnswerUiSources, ViewItem } from '../api';
import { createAnswerUiView } from './dom';
import { editSource } from './edits';

function mount(item: ViewItem, sources?: AnswerUiSources) {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const view = createAnswerUiView(root);
  const input = vi.fn();
  const render = (next?: AnswerUiSources, disabled = false) =>
    view.render(
      { revision: 1, nodes: [{ type: 'view', items: [item] }] },
      input,
      { sources: next, disabled }
    );
  render(sources);
  return { root, input, render, view };
}
test('follows a recorded field across reordered payloads, with an extra retry and a missing field', () => {
  const sources: AnswerUiSources = new Map([
    [
      'a@1',
      {
        kind: 'trace',
        fields: [
          ['search', 1, 'items', 3],
          ['search', 1, 'page', 1],
          ['load', 1, 'title', 'A'],
        ],
      },
    ],
    [
      'b@1',
      {
        kind: 'trace',
        fields: [
          ['search', 1, 'page', 1],
          ['search', 1, 'items', 0],
          ['search', 2, 'items', 3],
        ],
      },
    ],
  ]);
  const { root, render, input } = mount(
    { tag: 'traces', depth: 0, before: 'a@1', after: 'b@1' },
    sources
  );
  expect(root.querySelector('[role=status]')?.textContent).toContain('items');
  expect(root.textContent).toContain('Missing');
  expect(root.textContent).toContain('Added');
  const rows = root.querySelectorAll<HTMLButtonElement>('tbody button');
  rows[1].click();
  expect(root.querySelector('[role=status]')?.textContent).toContain('page');
  expect(input).not.toHaveBeenCalled();
  render(new Map());
  expect(root.textContent).toMatch(/unavailable/i);
  expect(root.querySelector('table')).toBeNull();
});
test('invalid recorded fields cannot be confused with literal null', () => {
  const sources: AnswerUiSources = new Map([
    ['a@1', { kind: 'trace', fields: [['search', 1, 'items', NaN]] }],
    ['b@1', { kind: 'trace', fields: [['search', 1, 'items', null]] }],
  ]);
  const { root } = mount(
    { tag: 'traces', depth: 0, before: 'a@1', after: 'b@1' },
    sources
  );
  expect(root.textContent).toMatch(/unavailable/i);
});
test('does not guess a pair from ambiguous identifiers', () => {
  const fields: [string, number, string, number][] = [
    ['run', 1, 'field', 1],
    ['run', 1, 'field', 2],
  ];
  const { root } = mount({
    tag: 'traces',
    depth: 0,
    before: fields,
    after: fields,
  });
  expect(root.textContent).toMatch(/duplicate/i);
});
test('exact original spans survive edits of different lengths and repeated text', () => {
  const source = '\tfirst A\r\n\tlast A  \r\n';
  expect(
    editSource(
      source,
      [
        ['first', 'start here'],
        ['A', 'B', 2],
      ],
      [true, true]
    )
  ).toEqual({ text: '\tstart here A\r\n\tlast B  \r\n' });
  expect(editSource(source, [['A', 'B']], [true])).toHaveProperty('error');
  expect(
    editSource(
      source,
      [
        ['last', 'new'],
        ['last A', 'last'],
      ],
      [true, true]
    )
  ).toHaveProperty('error');
  expect(
    editSource(
      source,
      [
        ['last', 'new'],
        ['last A', 'last'],
      ],
      [true, false]
    )
  ).toHaveProperty('text');
  expect(editSource(source, [['absent', 'new']], [true])).toHaveProperty(
    'error'
  );
});
test('copy reflects only checked replacements, and stale references cannot be copied', async () => {
  const writeText = vi
    .fn<(text: string) => Promise<void>>()
    .mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  try {
    const sources: AnswerUiSources = new Map([
      ['note@2', { kind: 'text', text: '\tShip Fri\n' }],
    ]);
    const { root, render, input } = mount(
      {
        tag: 'edits',
        depth: 0,
        source: 'note@2',
        changes: [
          ['Ship', 'Send'],
          ['Fri', 'Mon'],
        ],
      },
      sources
    );
    root.querySelectorAll<HTMLInputElement>('input')[1].click();
    render(sources);
    const old = root.querySelector('button');
    if (!old) throw new Error('Copy button missing');
    old.click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith('\tSend Fri\n');
    expect(input).not.toHaveBeenCalled();
    render(new Map());
    expect(root.textContent).toMatch(/unavailable/i);
    old.click();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(root.textContent).not.toContain('Fri');
    expect(root.querySelector('button')).toBeNull();
  } finally {
    Reflect.deleteProperty(navigator, 'clipboard');
  }
});
test('uses only approved image blobs, tracks region selection and releases object URLs', () => {
  const create = vi.fn(() => 'blob:captured'),
    revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL = create;
      static override revokeObjectURL = revoke;
    }
  );
  try {
    const image = {
      kind: 'image' as const,
      blob: new Blob(['pixels'], { type: 'image/png' }),
      alt: 'Toolbar',
      width: 320,
      height: 160,
      scale: 1,
      scrollX: 0,
      scrollY: 0,
      viewport: [400, 300] as const,
      crop: [0, 0] as readonly [number, number],
    };
    const { root, render, view } = mount(
      {
        tag: 'regions',
        depth: 0,
        before: 'a@1',
        after: 'b@2',
        boxes: [
          ['Save', 10, 10, 15, 20],
          ['Menu', 40, 20, 10, 20],
        ],
      },
      new Map([
        ['a@1', image],
        ['b@2', { ...image, scrollY: 100 }],
      ])
    );
    expect(root.querySelectorAll('img')).toHaveLength(2);
    expect(root.querySelector('input[type=range]')).toBeNull();
    root.querySelector('button')?.click();
    expect(root.querySelector('[role=status]')?.textContent).toContain('Menu');
    render(
      new Map([
        ['a@1', image],
        ['b@2', { ...image, crop: [20, 0] as const }],
      ])
    );
    expect(root.querySelector('input[type=range]')).toBeNull();
    render(
      new Map([
        ['a@1', image],
        ['b@2', image],
      ])
    );
    expect(root.querySelector('input[type=range]')).not.toBeNull();
    render(new Map());
    expect(root.querySelector('img')).toBeNull();
    expect(root.textContent).toMatch(/unavailable/i);
    view.destroy();
    expect(revoke.mock.calls.length).toBe(create.mock.calls.length);
  } finally {
    vi.unstubAllGlobals();
  }
});
