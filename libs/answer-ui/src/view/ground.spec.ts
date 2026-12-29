// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Frame, ViewItem } from '../api';
import { createAnswerUiView } from './dom';
import { drawnHigh, wordsBox } from './group';
import { answerUiStyles } from './styles';

// What the words in a drawing lie on, and the color and outline they get there.

const ink = 'var(--tp-answer-ui-ink-used)';
const paper = 'var(--tp-answer-ui-paper-used)';
type Shape = Partial<ViewItem>;
function mounted() {
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  return {
    host,
    /** The color and the outline of the last text of a drawing. */
    look(...shapes: Shape[]) {
      const items = [
        { tag: 'svg', depth: 0, width: 300, height: 200, label: 'Board' },
        ...shapes.map((p) => ({ depth: 1, ...p })),
      ];
      view.render({ revision: 1, nodes: [{ type: 'view', items }] } as Frame, () => undefined);
      const el = [...host.querySelectorAll<SVGTextElement>('text')].at(-1);
      if (!el) throw Error('No words');
      return {
        own: el.hasAttribute('data-on'),
        words: el.style.getPropertyValue('--words'),
        halo: el.style.getPropertyValue('--halo'),
        ...(el.hasAttribute('data-asked') && {
          asked: el.style.getPropertyValue('--asked'),
          behind: el.style.getPropertyValue('--behind'),
        }),
      };
    },
  };
}
const words = (more: Shape = {}): Shape => ({ tag: 'text', x: 100, y: 55, text: 'North', ...more });
const card = (more: Shape = {}): Shape => ({ tag: 'rect', x: 20, y: 20, width: 160, height: 60, fill: 'bad', ...more });
const plain = (color: string) => ({ own: true, words: color, halo: '' });
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('words inside one filled shape', () => {
  test.each([
    ['ink', paper],
    ['muted', paper],
    ['paper', ink],
    ['tint', ink],
    ['signal', 'var(--tp-answer-ui-on-mark-used)'],
    ['good', 'var(--tp-answer-ui-on-good-used)'],
    ['bad', 'var(--tp-answer-ui-on-bad-used)'],
    ['#1e3a8a', '#fff'],
    ['#fde68a', '#000'],
  ] as const)('of %s have a color that reads there and no outline', (fill, color) => {
    const { look } = mounted();
    expect(look(card({ fill }), words())).toEqual(plain(color));
  });
  const around: [string, Shape][] = [
    ['circle', { tag: 'circle', cx: 100, cy: 50, r: 30 }],
    ['ellipse', { tag: 'ellipse', cx: 100, cy: 50, rx: 60, ry: 20 }],
    ['sector', { tag: 'sector', cx: 100, cy: 50, r: 60, from: 0, to: 360 }],
    ['polygon', { tag: 'polygon', points: [[20, 20], [180, 20], [180, 80], [20, 80]] }],
    ['path', { tag: 'path', d: 'M 20 50 A 80 40 0 0 1 180 50 A 80 40 0 0 1 20 50 Z' }],
    ['round rect', card({ rx: 30 })],
  ];
  test.each(around)('which can be a %s', (_, shape) => {
    const { look } = mounted();
    expect(look({ ...shape, fill: 'bad' }, words())).toEqual(plain('var(--tp-answer-ui-on-bad-used)'));
  });
  test('also a path whose steps are longer when each is written from the corner of the drawing', () => {
    const { look } = mounted();
    const d = 'M20.125 20.125' + 'l1.1.01'.repeat(130) + 'v60' + 'l-2.2-.02'.repeat(65) + 'z';
    expect(d.length).toBeLessThan(2000);
    expect(look({ tag: 'path', d, fill: 'bad' }, words())).toEqual(plain('var(--tp-answer-ui-on-bad-used)'));
  });
  test('and not the hole in a ring, or a path that is only a line', () => {
    const { look } = mounted();
    const ring: Shape = { tag: 'sector', cx: 100, cy: 50, r: 60, inner: 40, from: 0, to: 360, fill: 'bad' };
    expect(look(ring, words())).toEqual(plain(ink));
    expect(look({ tag: 'path', d: 'M 20 20 H 180 V 80 H 20 Z', stroke: 'bad' }, words())).toEqual(plain(ink));
  });
  test('go by the topmost one, and by nothing drawn over them', () => {
    const { look } = mounted();
    const top = card({ x: 40, width: 120, fill: 'paper' });
    expect(look(card(), top, words())).toEqual(plain(ink));
    expect(look(top, card(), words())).toEqual(plain('var(--tp-answer-ui-on-bad-used)'));
    expect(look(card(), words(), top)).toEqual(plain('var(--tp-answer-ui-on-bad-used)'));
  });
  test('look through a faint one', () => {
    const { look } = mounted();
    expect(look(card({ opacity: 0.3 }), words())).toEqual(plain(ink));
    expect(look(card({ fill: 'ink' }), card({ opacity: 0.3 }), words())).toEqual(plain(paper));
    // A group makes all in it as faint, and nothing fainter than its own words.
    const group: Shape = { tag: 'g', opacity: 0.3 };
    expect(look(group, card({ depth: 2 }), words())).toEqual(plain(ink));
    expect(look(group, card({ depth: 2 }), words({ depth: 2 }))).toEqual(plain('var(--tp-answer-ui-on-bad-used)'));
    // Half of the color of the text is too close to the text.
    expect(look(card({ fill: 'ink', opacity: 0.5 }), words()).halo).toBe(paper);
    expect(look(card({ fill: 'bad', opacity: 0.5 }), words()).halo).toBe('');
    // Between the two it is not sure, so they keep an outline.
    expect(look(card({ opacity: 0.7 }), words())).toEqual({ own: true, words: ink, halo: paper });
  });
  test('are found where groups and turns put them', () => {
    const { look } = mounted();
    const far: Shape = { tag: 'g', x: 100, y: 50, rotate: 90 };
    // Turned, the strip is as wide as the letters are high.
    const strip: Shape = { tag: 'rect', depth: 2, x: -40, y: -10, width: 80, height: 20, fill: 'bad' };
    expect(look(far, strip, words({ rotate: 90, x: 96, y: 50 })).halo).toBe('');
    expect(look(far, strip, words()).halo).toBe(paper);
  });
});

describe('words in a color of the answer', () => {
  test('on a fill of its own are drawn as written', () => {
    const { look } = mounted();
    expect(look(card({ fill: '#ffffff' }), words({ tone: '#767676' }))).toEqual(plain('#767676'));
  });
  test('elsewhere come closer to the text of the page, and have no dark outline there', () => {
    const { look } = mounted();
    const near = `color-mix(in srgb, #f97316 60%, ${ink})`;
    // Where it does not read there, as white on a white page, the style sheet has black or white instead.
    expect(look(words({ tone: '#f97316' }))).toEqual({ ...plain(ink), asked: near, behind: paper });
    expect(look(card({ fill: 'tint' }), words({ tone: '#f97316' }))).toEqual({
      ...plain(ink),
      asked: near,
      behind: 'var(--tp-answer-ui-tint-used)',
    });
    expect(answerUiStyles).toMatch(/text\[data-asked\] \{ fill: color\(from .*var\(--asked\).*var\(--behind\)/);
    expect(look(card(), words({ tone: '#ffffff' }))).toEqual(plain('var(--tp-answer-ui-on-bad-used)'));
  });
  test('leave a tone of the page its color on a fill of its own', () => {
    const { look } = mounted();
    expect(look(card({ fill: '#fff5f5' }), words({ tone: 'bad' }))).toEqual({
      ...plain('#000'),
      asked: 'var(--tp-answer-ui-bad-used)',
      behind: '#fff5f5',
    });
    // And nothing of it stays when the words change.
    expect(look(card({ fill: '#fff5f5' }), words())).toEqual(plain('#000'));
  });
  test('stay apart from what they only partly lie on', () => {
    const { look } = mounted();
    expect(look(card({ x: 100 }), words({ tone: '#ffffff' }))).toEqual({ own: false, words: '', halo: '#000' });
  });
});

describe('words that something crosses', () => {
  const line: Shape = { tag: 'line', x1: 0, y1: 50, x2: 300, y2: 50, stroke: 'muted' };
  test('a rectangle outline keeps its closing side and lets the background through', () => {
    const { host, look } = mounted();
    const shape = card({ fill: undefined, stroke: 'ink', dash: 0.001 });
    const outline = { ...shape, outline: true as const };
    expect(look(shape, words())).toEqual(plain(paper));
    expect(look(outline, words())).toEqual(plain(ink));
    const rect = host.querySelector('rect');
    expect(rect?.getAttribute('fill')).toBe('none');
    expect(rect?.hasAttribute('data-fill')).toBe(false);
    expect(rect?.getAttribute('data-stroke')).toBe('ink');
    const dash = Number(rect?.getAttribute('stroke-dasharray')?.split(' ')[0]);
    expect(dash).toBeCloseTo((160 + 60) * 2 / 2000 / 1.75, 6);
    expect(look(outline, words({ x: 20 }))).toEqual(look(line, words()));
    expect(look(shape, words())).toEqual(plain(paper));
    expect(host.querySelector('rect')?.getAttribute('data-fill')).toBe('ink');
  });
  test('a polygon outline lets the background through and its closing side crosses words', () => {
    const { host, look } = mounted();
    const outline: Shape = { tag: 'polygon', points: [[20, 20], [180, 20], [180, 80], [20, 80]], stroke: 'ink' };
    expect(look({ ...outline, fill: 'ink' }, words())).toEqual(plain(paper));
    expect(look(outline, words())).toEqual(plain(ink));
    const el = host.querySelector('polygon');
    expect(el?.getAttribute('fill')).toBe('none');
    expect(el?.hasAttribute('data-fill')).toBe(false);
    expect(el?.getAttribute('data-stroke')).toBe('ink');
    const edge = words({ x: 20 });
    expect(look(outline, edge)).toEqual(look(line, words()));
    expect(look({ ...outline, tag: 'polyline' }, edge)).toEqual(plain(ink));
  });
  test('have an outline of what is behind both', () => {
    const { look } = mounted();
    // The style sheet has the outline of the page.
    expect(look(line, words())).toEqual({ own: false, words: '', halo: '' });
    expect(look(card(), line, words())).toEqual({
      own: true,
      words: 'var(--tp-answer-ui-on-bad-used)',
      halo: 'var(--tp-answer-ui-bad-used)',
    });
    expect(look(card({ x: 100 }), words()).halo).toBe(paper);
  });
  test('lose it when that moves away', () => {
    const { look } = mounted();
    expect(look(card(), line, words()).halo).not.toBe('');
    expect(look(card(), { ...line, y1: 75, y2: 75 }, words()).halo).toBe('');
  });
  test('are as long as the page draws them, where it can say so', () => {
    const { look } = mounted();
    const small = card({ x: 75, width: 50 });
    expect(look(small, words()).halo).toBe('');
    const proto = SVGElement.prototype as unknown as { getComputedTextLength?: () => number };
    proto.getComputedTextLength = () => 60;
    try {
      expect(look(small, words()).halo).toBe(paper);
    } finally {
      delete proto.getComputedTextLength;
    }
    // Letters of code are wide.
    const tight = card({ x: 75.5, width: 49 });
    expect(look(tight, words({ text: 'illiill' })).halo).toBe('');
    expect(look(tight, words({ text: 'illiill', code: true })).halo).toBe(paper);
  });
});

test('the box of code has one width for every letter', () => {
  const wide = (more: Shape) => {
    const [left, , right] = wordsBox({ tag: 'text', depth: 1, x: 0, y: 0, text: '12345 7890', ...more } as ViewItem, 6, 10, 3);
    return right - left;
  };
  expect(wide({})).toBeCloseTo(60);
  expect(wide({ weight: 'bold' })).toBeCloseTo(63.6);
  expect(wide({ code: true })).toBeCloseTo(73);
  expect(wide({ code: true, weight: 'bold' })).toBeCloseTo(73);
});

test('a drawing is as high as its form asks, and no more than a wide page can take', () => {
  const high = (width: number, height: number, room: number) =>
    Math.round(drawnHigh({ tag: 'svg', depth: 0, width, height }, room));
  expect(high(350, 400, 408)).toBe(466);
  expect(high(340, 320, 408)).toBe(384);
  expect(high(100, 900, 400)).toBe(640);
  expect(high(350, 400, 1000)).toBe(549);
  expect(high(320, 80, 1000)).toBe(250);
  expect(high(320, 160, 1000)).toBe(330);
});
