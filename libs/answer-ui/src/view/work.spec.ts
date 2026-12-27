// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api';
import { drawChart, type ChartData } from './chart';
import * as groups from './group';
import { renderItems } from './items';
import { titleTables } from './table';

// How much work the largest drawings are, counted and not timed: it grows
// with how much there is, and not with one count times another.

vi.mock('./group', async (original) => {
  const all = await original<typeof groups>();
  return { ...all, outOf: vi.fn(all.outOf) };
});
beforeEach(() => {
  vi.mocked(groups.outOf).mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});
const draw = (items: object[]) => {
  const host = document.body.appendChild(document.createElement('div'));
  host.className = 'tp-answer-ui-view';
  renderItems(host, items as ViewItem[], () => undefined);
  return host;
};
function must<T>(value: T | null): T {
  if (value === null) throw Error('Missing value');
  return value;
}
const many = <T,>(length: number, of: (i: number) => T) => Array.from({ length }, (_, i) => of(i));

test('a chart whose values can be moved is not looked through again for each of them', () => {
  const looks = (count: number) => {
    let read = 0;
    const values = new Proxy(many(count, (i) => i + 0.5), {
      get(list, key) {
        if (typeof key === 'string' && /^\d+$/.test(key)) read++;
        return Reflect.get(list, key) as unknown;
      },
    });
    const edit = { min: 0, max: 200, step: 0.5, disabled: false, change: () => undefined };
    const chart: ChartData = { kind: 'bar', title: 'Cost', unit: '', labels: many(count, String), series: [['', values]], edit };
    drawChart(document.createElement('figure'), chart);
    return read;
  };
  expect(looks(128)).toBeLessThan(looks(32) * 5);
});

test('words in a drawing are held against the lines near them, and not against every corner', () => {
  const path = 'M0 0' + 'h1v1'.repeat(400);
  const texts = many(50, (i) => ({ tag: 'text', depth: 1, x: 10 * i, y: 10 * i, text: 'North' }));
  draw([
    { tag: 'svg', depth: 0, label: 'Board', width: 500, height: 500 },
    { tag: 'g', depth: 1, rotate: 0 },
    { tag: 'path', depth: 2, d: path, stroke: 'ink' },
    ...texts,
  ]);
  // There are 800 corners for each of the 50 texts.
  expect(vi.mocked(groups.outOf).mock.calls.length).toBeLessThan(10_000);
  expect(document.querySelectorAll('text')).toHaveLength(50);
});

test('no line has more dashes than a browser draws at once, and an ordinary one has those it asks for', () => {
  const dash = (item: object) => {
    const host = draw([{ tag: 'svg', depth: 0, label: 'Board', width: 300, height: 200 }, { depth: 1, stroke: 'ink', ...item }]);
    return must(host.querySelector('[stroke-dasharray]')).getAttribute('stroke-dasharray')?.split(' ').map(Number) ?? [];
  };
  const line = { tag: 'line', x1: 0, y1: 0, x2: 300, y2: 0 };
  expect(dash({ ...line, dash: 6 })).toEqual([6, 4.5]);
  expect(dash({ ...line, dash: 0.5 })).toEqual([0.5, 0.375]);
  for (const [item, length] of [
    [line, 300],
    [{ tag: 'circle', cx: 0, cy: 0, r: 4096 }, 2 * Math.PI * 4096],
    [{ tag: 'polygon', points: [[0, 0], [3000, 0], [3000, 4000]] }, 12000],
  ] as const) {
    const [on, off] = dash({ ...item, dash: 1e-9 });
    expect(length / (on + off)).toBeLessThan(2100);
    expect(length / (on + off)).toBeGreaterThan(1900);
  }
});

test('on a map a ring or a track of which nearly nothing is on the page is drawn without dashes', () => {
  const far = (span: number) => {
    const host = draw([
      { tag: 'map', depth: 0, label: 'Practice', span, rings: [[1, 0, 1, '1 NM']], tracks: [['Route', [[0, 0], [9, 0]], 'dash']] },
    ]);
    return host.querySelectorAll('.map-rings [data-far], .map-track[data-far]').length;
  };
  expect(far(3)).toBe(0);
  expect(far(0.1)).toBe(0);
  expect(far(0.001)).toBe(2);
});

test('names on a map are held against the lines near them, and not against every line', () => {
  const work = (turns: number) => {
    const turned = vi.spyOn(Math, 'cos');
    draw([
      {
        tag: 'map', depth: 0, label: 'Practice',
        places: many(16, (i) => ['Practice area ' + i, i % 4, Math.floor(i / 4), 'fix', 0]),
        tracks: many(8, (k) => ['Track ' + k, many(turns, (i) => (i ? [(i * 7) % 5, (i * 13 + k) % 5, 359] : [0, 0])), 'solid']),
      },
    ]);
    const count = turned.mock.calls.length;
    turned.mockRestore();
    return count;
  };
  // The tracks themselves are 16 times as long. What the names ask is not.
  expect(work(48)).toBeLessThan(work(3) * 8);
});

test('the texts of an answer are read once for all the tables in it', () => {
  const lower = vi.spyOn(String.prototype, 'toLowerCase');
  const items = (count: number) =>
    many(count, (i) => [
      { tag: 'text', depth: 0, text: 'About ' + i },
      { tag: 'table', depth: 0, label: 'Table ' + i, head: ['a'], rows: [] },
    ]).flat();
  const work = (count: number) => {
    const host = draw(items(count));
    lower.mockClear();
    titleTables(host);
    return lower.mock.calls.length;
  };
  expect(work(64)).toBeLessThan(work(16) * 6);
});
