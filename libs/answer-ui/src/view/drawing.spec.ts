// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Frame, ViewItem } from '../api';
import { createAnswerUiView } from './dom';
import { matchItems } from './match';
import { answerUiStyles } from './styles';

let still = false;
beforeEach(() => {
  still = false;
  document.body.replaceChildren();
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
  });
  vi.stubGlobal('matchMedia', () => ({ matches: still }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const pass = (ms: number) => vi.advanceTimersByTime(ms);
/** A drawing of shapes, which are in it and not in a group unless they say so. */
const drawing = (...shapes: Partial<ViewItem>[]) =>
  [
    { tag: 'svg', depth: 0, width: 200, height: 100, label: 'Board' },
    ...shapes.map((p) => ({ depth: 1, ...p })),
  ] as ViewItem[];
function mounted(items: ViewItem[]) {
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  const sent: unknown[] = [];
  const render = (next: ViewItem[]) =>
    view.render({ revision: 1, nodes: [{ type: 'view', items: next }] } as Frame, (_, code) => {
      sent.push(code);
    });
  render(items);
  const svg = host.querySelector('svg') as SVGSVGElement;
  /** The shapes of the drawing as the page has them, heads and all. */
  const drawn = (inside: Element = svg) => [...inside.children];
  const one = (selector: string) => {
    const el = host.querySelector(selector);
    if (!el) throw Error('Nothing drawn for ' + selector);
    return el;
  };
  const attr = (selector: string, name: string) => one(selector).getAttribute(name);
  return { host, svg, render, sent, drawn, one, attr };
}
const numbers = (text: string | null) => (text?.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);
/** The heads of a line: for each its tip, the way it points, how long and how wide it is. */
function heads(head: Element | null) {
  const all = numbers(head?.getAttribute('d') ?? '');
  const found = [];
  for (let i = 0; i < all.length; i += 6) {
    const [x, y, ax, ay, bx, by] = all.slice(i, i + 6);
    const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
    const long = Math.hypot(x - mx, y - my);
    found.push({
      tip: [x, y],
      way: [(x - mx) / long, (y - my) / long],
      long,
      wide: Math.hypot(ax - bx, ay - by),
    });
  }
  return found;
}
const near = (pair: number[], digits = 2) => pair.map((n) => expect.closeTo(n, digits));
type Ways = { start: number[]; end: number[] };
/** A line with ends, where they are and the way a head on each points. */
const lines: [name: string, item: Partial<ViewItem>, tips: Ways, ways: Ways][] = [
  [
    'line',
    { tag: 'line', x1: 10, y1: 50, x2: 110, y2: 50, stroke: 'ink' },
    { start: [10, 50], end: [110, 50] },
    { start: [-1, 0], end: [1, 0] },
  ],
  [
    'polyline',
    { tag: 'polyline', points: [[10, 10], [60, 10], [60, 60]], stroke: 'ink' },
    { start: [10, 10], end: [60, 60] },
    { start: [-1, 0], end: [0, 1] },
  ],
  [
    'path of lines',
    { tag: 'path', d: 'M10 10L60 10L60 60', stroke: 'ink' },
    { start: [10, 10], end: [60, 60] },
    { start: [-1, 0], end: [0, 1] },
  ],
  [
    'path of a bend',
    { tag: 'path', d: 'M10 50Q60 0 110 50', stroke: 'ink' },
    { start: [10, 50], end: [110, 50] },
    { start: [-Math.SQRT1_2, Math.SQRT1_2], end: [Math.SQRT1_2, Math.SQRT1_2] },
  ],
  [
    'path of a curve whose last bend is its end',
    { tag: 'path', d: 'M10 10C10 60 60 60 60 60', stroke: 'ink' },
    { start: [10, 10], end: [60, 60] },
    { start: [0, -1], end: [1, 0] },
  ],
];

describe('an arrowhead', () => {
  describe.each(lines)('of a %s', (_, item, tips, ways) => {
    test.each(['end', 'start', 'both'] as const)('at its %s has its tip on the end and points along it', (arrow) => {
      const { drawn } = mounted(drawing({ ...item, arrow }));
      const [shaft, head, ...more] = drawn();
      expect(more).toEqual([]);
      expect(shaft.tagName).toBe(item.tag);
      expect(head.tagName).toBe('path');
      const wanted = arrow === 'both' ? (['start', 'end'] as const) : [arrow];
      expect(heads(head)).toEqual(
        wanted.map((at) => ({
          tip: near(tips[at]),
          way: near(ways[at]),
          // By the width of the line, which is one here.
          long: expect.closeTo(7, 2),
          wide: expect.closeTo(5.5, 2),
        }))
      );
    });
  });
  test.each(['end', 'start', 'both'] as const)('of an arc at its %s lies along the curve', (arrow) => {
    for (const [from, to] of [
      [0, 90],
      [90, 0],
      [300, 420],
    ]) {
      const { drawn } = mounted(drawing({ tag: 'arc', cx: 100, cy: 50, r: 40, from, to, arrow }));
      const [shaft, head] = drawn();
      const place = (angle: number) => {
        const turn = (angle * Math.PI) / 180;
        return [100 + 40 * Math.sin(turn), 50 - 40 * Math.cos(turn)];
      };
      const forward = (angle: number) => {
        const turn = (angle * Math.PI) / 180;
        const sign = to < from ? -1 : 1;
        return [sign * Math.cos(turn), sign * Math.sin(turn)];
      };
      const found = heads(head);
      expect(found).toHaveLength(arrow === 'both' ? 2 : 1);
      const end = arrow === 'start' ? undefined : found.at(-1);
      const start = arrow === 'end' ? undefined : found[0];
      if (end) {
        expect(end.tip).toEqual(near(place(to)));
        // Nearly the way the curve goes at its very end, turned a little back along it.
        const [fx, fy] = forward(to);
        expect(end.way[0] * fx + end.way[1] * fy).toBeGreaterThan(0.99);
        expect(end.way[0] * fx + end.way[1] * fy).toBeLessThan(1);
      }
      if (start) {
        expect(start.tip).toEqual(near(place(from)));
        const [fx, fy] = forward(from);
        expect(start.way[0] * -fx + start.way[1] * -fy).toBeGreaterThan(0.99);
      }
      // The curve itself stays on its circle and ends under each head.
      const d = numbers(shaft.getAttribute('d'));
      const first = d.slice(0, 2);
      const last = d.slice(-2);
      for (const [x, y] of [first, last]) expect(Math.hypot(x - 100, y - 50)).toBeCloseTo(40, 1);
      const gap = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      expect(gap(first, place(from))).toBeCloseTo(start ? 3.5 : 0, 1);
      expect(gap(last, place(to))).toBeCloseTo(end ? 3.5 : 0, 1);
    }
  });
  test('of an arc in a path lies along that curve too, and the arc keeps its shape', () => {
    const { drawn } = mounted(
      drawing({ tag: 'path', d: 'M60 50A40 40 0 1 1 100 90', stroke: 'ink', strokeWidth: 2, arrow: 'both' })
    );
    const [shaft, head] = drawn();
    const [start, end] = heads(head);
    expect(start.tip).toEqual(near([60, 50]));
    expect(end.tip).toEqual(near([100, 90]));
    // It runs up from the left, round the top, and comes in at the bottom going left.
    expect(start.way[1]).toBeGreaterThan(0.99);
    expect(end.way[0]).toBeLessThan(-0.99);
    const d = numbers(shaft.getAttribute('d'));
    expect(d.slice(2, 7)).toEqual([40, 40, 0, 1, 1]);
    for (const [x, y] of [d.slice(0, 2), d.slice(-2)]) expect(Math.hypot(x - 100, y - 50)).toBeCloseTo(40, 1);
    // A half of what is left of a short arc is the short way round.
    const { drawn: short } = mounted(
      drawing({ tag: 'path', d: 'M60 50A40 40 0 1 1 59 60', stroke: 'ink', strokeWidth: 2, arrow: 'both' })
    );
    expect(numbers(short()[0].getAttribute('d')).slice(2, 7)).toEqual([40, 40, 0, 1, 1]);
    const { drawn: tiny } = mounted(
      drawing({ tag: 'path', d: 'M60 50A6 6 0 1 1 66 56', stroke: 'ink', strokeWidth: 2, arrow: 'both' })
    );
    expect(numbers(tiny()[0].getAttribute('d')).slice(2, 7)).toEqual([6, 6, 0, 0, 1]);
  });
  test('ends its line under it, so that the tip is sharp', () => {
    const line = (arrow?: ViewItem['arrow']) =>
      mounted(drawing({ tag: 'line', x1: 10, y1: 50, x2: 110, y2: 50, stroke: 'ink', strokeWidth: 2, arrow }));
    const ends = (arrow?: ViewItem['arrow']) => {
      const { attr } = line(arrow);
      return [attr('line', 'x1'), attr('line', 'x2')];
    };
    expect(ends()).toEqual(['10', '110']);
    // A head on a line this wide is ten long, and hides half of that.
    expect(ends('end')).toEqual(['10', '105']);
    expect(ends('start')).toEqual(['15', '110']);
    expect(ends('both')).toEqual(['15', '105']);
    const { attr } = mounted(
      drawing({ tag: 'polyline', points: [[10, 10], [60, 10], [60, 60]], stroke: 'ink', strokeWidth: 2, arrow: 'both' })
    );
    expect(attr('polyline', 'points')).toBe('15,10 60,10 60,55');
    const path = mounted(drawing({ tag: 'path', d: 'M10 10L60 10L60 60', stroke: 'ink', strokeWidth: 2, arrow: 'both' }));
    expect(path.attr('path', 'd')).toBe('M15 10L60 10L60 55');
    // No more than half of a short line, which still shows which way it goes.
    const short = mounted(drawing({ tag: 'line', x1: 10, y1: 50, x2: 14, y2: 50, stroke: 'ink', strokeWidth: 2, arrow: 'end' }));
    expect(short.attr('line', 'x2')).toBe('12');
    // A path that closes ends where it began, and stays whole.
    const closed = mounted(drawing({ tag: 'path', d: 'M10 10L60 10L60 60Z', stroke: 'ink', arrow: 'end' }));
    expect(closed.attr('path', 'd')).toBe('M10 10L60 10L60 60Z');
    expect(heads(closed.drawn()[1])).toMatchObject([{ tip: [10, 10] }]);
  });
  test('grows with the width of its line', () => {
    const size = (strokeWidth?: number) => {
      const { drawn } = mounted(
        drawing({ tag: 'line', x1: 10, y1: 50, x2: 110, y2: 50, stroke: 'ink', strokeWidth, arrow: 'end' })
      );
      const [{ long, wide }] = heads(drawn()[1]);
      return [long, wide];
    };
    expect(size()).toEqual(near([7, 5.5]));
    expect(size(2)).toEqual(near([10, 8]));
    expect(size(4)).toEqual(near([16, 13]));
  });
  test('has the paint of its line, of the theme or its own, and is as faint', () => {
    const head = (more: Partial<ViewItem>) => {
      const { drawn } = mounted(drawing({ tag: 'line', x1: 10, y1: 50, x2: 110, y2: 50, arrow: 'end', ...more }));
      const [line, shape] = drawn();
      // The line is the only thing with a line around it. Its head is filled.
      expect(shape.hasAttribute('stroke')).toBe(false);
      expect(shape.hasAttribute('data-fill')).toBe(false);
      expect(shape.getAttribute('fill')).toBe(line.getAttribute('stroke'));
      return [shape.getAttribute('data-head'), shape.getAttribute('opacity')];
    };
    expect(head({})).toEqual(['ink', null]);
    for (const name of ['ink', 'paper', 'signal', 'muted', 'tint'] as const) {
      expect(head({ stroke: name })).toEqual([name, null]);
      const paint = name === 'signal' ? 'mark' : name;
      expect(answerUiStyles).toContain(
        `.tp-answer-ui-view :is([data-fill='${name}'], [data-head='${name}']) { fill: var(--tp-answer-ui-${paint}-used); }`
      );
    }
    expect(head({ stroke: '#2f7d5b' })).toEqual(['own', null]);
    expect(head({ stroke: 'signal', opacity: 0.4 })).toEqual(['signal', '0.4']);
    const arc = mounted(drawing({ tag: 'arc', cx: 50, cy: 50, r: 40, from: 0, to: 90, arrow: 'end' }));
    expect(arc.drawn()[1].getAttribute('data-head')).toBe('ink');
  });
  test('stays the same shape from frame to frame, and goes with its line', () => {
    const line = (more: Partial<ViewItem> = {}): Partial<ViewItem> => ({
      tag: 'line',
      x1: 10,
      y1: 50,
      x2: 110,
      y2: 50,
      stroke: 'ink',
      arrow: 'end',
      ...more,
    });
    const dot: Partial<ViewItem> = { tag: 'circle', cx: 5, cy: 5, r: 2, fill: 'ink' };
    const { render, drawn } = mounted(drawing(line(), dot));
    const [shaft, head, circle] = drawn();
    expect(drawn().map((el) => el.tagName)).toEqual(['line', 'path', 'circle']);
    pass(1000);
    render(drawing(line({ x2: 150, stroke: 'signal', arrow: 'both' }), dot));
    expect(drawn()).toEqual([shaft, head, circle]);
    expect(head.getAttribute('data-head')).toBe('signal');
    pass(400);
    expect(heads(head)).toMatchObject([{ tip: [10, 50] }, { tip: [150, 50] }]);
    // What comes new after the line comes after its head.
    render(drawing(line(), { tag: 'rect', x: 1, y: 1, width: 2, height: 2, fill: 'ink' }, dot));
    expect(drawn().map((el) => el.tagName)).toEqual(['line', 'path', 'rect', 'circle']);
    expect(drawn().slice(0, 2)).toEqual([shaft, head]);
    expect(drawn()[3]).toBe(circle);
    // And what comes new before it leaves the two together.
    render(drawing(dot, line(), dot));
    expect(drawn().map((el) => el.tagName)).toEqual(['circle', 'line', 'path', 'circle']);
    render(drawing(line({ arrow: undefined }), dot));
    expect(drawn().map((el) => el.tagName)).toEqual(['line', 'circle']);
    expect(drawn()[0].getAttribute('x2')).toBe('110');
    render(drawing(line(), dot));
    expect(drawn().map((el) => el.tagName)).toEqual(['line', 'path', 'circle']);
    render(drawing(dot));
    expect(drawn().map((el) => el.tagName)).toEqual(['circle']);
  });
  test('follows its line on the way to a new place', () => {
    const line = (x2: number) => drawing({ tag: 'line', x1: 10, y1: 50, x2, y2: 50, stroke: 'ink', strokeWidth: 2, arrow: 'end' });
    const { render, drawn, attr } = mounted(line(50));
    pass(1000);
    render(line(150));
    expect(heads(drawn()[1])[0].tip).toEqual([50, 50]);
    pass(96);
    const [x] = heads(drawn()[1])[0].tip;
    expect(x).toBeGreaterThan(50);
    expect(x).toBeLessThan(150);
    expect(Number(attr('line', 'x2'))).toBeCloseTo(x - 5, 2);
    pass(300);
    expect(heads(drawn()[1])[0].tip).toEqual([150, 50]);
    expect(attr('line', 'x2')).toBe('145');
  });
});

test('side labels stay clear of later filled rectangles when the margin has room', () => {
  const caption = (x: number): Partial<ViewItem> => ({ tag: 'text', x, y: 50, text: '20 units' });
  const panel: Partial<ViewItem> = { tag: 'rect', x: 64, y: 10, width: 72, height: 80, fill: 'paper' };
  const { host, render } = mounted(drawing(caption(146), panel));
  const dx = () => Number(host.querySelector('text')?.getAttribute('dx'));
  expect(dx()).toBeGreaterThan(16);
  render(drawing(caption(54), panel));
  expect(dx()).toBeLessThan(-16);
  for (const items of [
    drawing(caption(100), panel),
    drawing(panel, caption(146)),
    drawing(caption(146), { ...panel, width: 80 }),
    drawing(caption(146), { ...panel, opacity: 0 }),
    drawing(caption(146), { ...panel, outline: true, fill: undefined }),
    drawing(caption(146), { ...panel, y: 60 }),
    drawing({ ...caption(146), anchor: 'start' }, panel),
    drawing(caption(146), { ...panel, drag: true }),
    drawing(caption(146), panel, { ...panel, x: 180, width: 20 }),
  ]) {
    render(items);
    expect(dx()).toBe(0);
  }
});

test('clipped captions move just inside the drawing without changing their coordinates', () => {
  const caption = (x: number, props: Partial<ViewItem> = {}): Partial<ViewItem> =>
    ({ tag: 'text', x, y: 28, text: 'Incoming', ...props });
  const { host, render } = mounted(drawing(caption(5)));
  const label = () => host.querySelector('text') as SVGTextElement;
  const dx = () => Number(label().getAttribute('dx'));
  expect(dx()).toBeGreaterThan(20);
  expect(label().getAttribute('x')).toBe('5');
  render(drawing(caption(195)));
  expect(dx()).toBeLessThan(-20);
  render(drawing(caption(100)));
  expect(dx()).toBe(0);
  render(drawing({ tag: 'g', x: 12, scale: 2 }, caption(2, { depth: 2 })));
  expect(dx()).toBeGreaterThan(0);
  for (const item of [caption(-1), caption(5, { rotate: 45 }), caption(5, { press: true }),
    caption(5, { anchor: 'start' }), caption(5, { text: 'Long'.repeat(30) })]) {
    render(drawing(item));
    expect(dx()).toBe(0);
  }
});

describe('a group', () => {
  const dot: Partial<ViewItem> = { tag: 'circle', cx: 1, cy: 1, r: 1, fill: 'ink' };
  test('holds its shapes, and puts, turns and sizes them', () => {
    const { svg, drawn } = mounted(
      drawing(
        { tag: 'g', x: 10, y: 20, rotate: 30, scale: 2, opacity: 0.5 },
        { ...dot, depth: 2 },
        { tag: 'g', depth: 2, rotate: 90, cx: 5, cy: 6 },
        { tag: 'line', depth: 3, x1: 0, y1: 0, x2: 9, y2: 9, arrow: 'end' },
        { tag: 'text', depth: 3, x: 1, y: 2, text: 'a' },
        { tag: 'g' },
        dot
      )
    );
    const [outer, empty, last] = drawn();
    expect([outer.tagName, empty.tagName, last.tagName]).toEqual(['g', 'g', 'circle']);
    expect(outer.getAttribute('transform')).toBe('translate(10 20) rotate(30 0 0) scale(2)');
    expect(outer.getAttribute('opacity')).toBe('0.5');
    expect(outer.hasAttribute('fill')).toBe(false);
    const [circle, inner] = drawn(outer);
    expect([circle.tagName, inner.tagName]).toEqual(['circle', 'g']);
    expect(inner.getAttribute('transform')).toBe('translate(0 0) rotate(90 5 6) scale(1)');
    expect(drawn(inner).map((el) => el.tagName)).toEqual(['line', 'path', 'text']);
    expect(empty.getAttribute('transform')).toBe('translate(0 0) rotate(0 0 0) scale(1)');
    expect(empty.hasAttribute('opacity')).toBe(false);
    expect(drawn(empty)).toEqual([]);
    expect(svg.querySelectorAll('g')).toHaveLength(3);
  });
  test('keeps its names as large as the others, however large it draws', () => {
    const scene = (outer: number, inner: number) =>
      drawing(
        { tag: 'g', scale: outer },
        { tag: 'g', depth: 2, scale: inner, rotate: 45 },
        { tag: 'text', depth: 3, x: 1, y: 2, text: 'a' },
        { tag: 'g' }
      );
    const { render, drawn } = mounted(scene(2, 1.5));
    const [outer, empty] = drawn() as SVGElement[];
    const [inner] = drawn(outer) as SVGElement[];
    const grown = (el: SVGElement) => el.style.getPropertyValue('--grown');
    expect([grown(outer), grown(inner), grown(empty)]).toEqual(['2', '3', '']);
    expect(answerUiStyles).toContain('calc(var(--name, 12px) * var(--size) / var(--grown, 1))');
    render(scene(1, 0.5));
    expect([grown(outer), grown(inner)]).toEqual(['', '0.5']);
    render(scene(2, 0.5));
    expect([grown(outer), grown(inner)]).toEqual(['2', '']);
  });
  test('stays the same group from frame to frame, with what is in it', () => {
    const scene = (x: number, more: Partial<ViewItem>[] = []) =>
      drawing({ tag: 'g', x }, { ...dot, depth: 2 }, ...more.map((p) => ({ ...p, depth: 2 })), dot);
    const { render, drawn } = mounted(scene(10));
    const [group, after] = drawn();
    const [inside] = drawn(group);
    pass(1000);
    render(scene(60));
    expect(drawn()).toEqual([group, after]);
    expect(drawn(group)).toEqual([inside]);
    render(scene(60, [{ tag: 'rect', x: 1, y: 1, width: 2, height: 2, fill: 'ink' }]));
    expect(drawn()).toEqual([group, after]);
    expect(drawn(group).map((el) => el.tagName)).toEqual(['circle', 'rect']);
    expect(drawn(group)[0]).toBe(inside);
    render(drawing(dot));
    expect(drawn().map((el) => el.tagName)).toEqual(['circle']);
    // A shape continues in the group it was in, and in no other.
    const before = drawing({ tag: 'g', x: 1 }, { ...dot, depth: 2, label: 'A' }, { tag: 'g', x: 2 }, { ...dot, depth: 2, label: 'B' });
    const later = drawing({ tag: 'g', x: 2 }, { ...dot, depth: 2, label: 'B' });
    expect(matchItems(before, before)).toEqual([0, 1, 2, 3, 4]);
    const kept = matchItems(before, later);
    expect(kept[0]).toBe(0);
    expect(before[kept[1]]?.tag).toBe('g');
    expect([-1, kept[1] + 1]).toContain(kept[2]);
  });
  test('moves, turns the short way round and grows on the way to its next frame', () => {
    const scene = (x: number, rotate: number, scale: number) =>
      drawing({ tag: 'g', x, y: 5, rotate, scale, cx: 3, cy: 4 }, { ...dot, depth: 2 });
    const { render, attr } = mounted(scene(10, 170, 1));
    const now = () => numbers(attr('g', 'transform'));
    expect(now()).toEqual([10, 5, 170, 3, 4, 1]);
    pass(1000);
    render(scene(110, -170, 2));
    expect(now()).toEqual([10, 5, 170, 3, 4, 1]);
    pass(96);
    const [x, y, turn, cx, cy, size] = now();
    expect(x).toBeGreaterThan(10);
    expect(x).toBeLessThan(110);
    // Twenty degrees past half a turn, and not three hundred and forty back.
    expect(turn).toBeGreaterThan(170);
    expect(turn).toBeLessThan(190);
    expect(size).toBeGreaterThan(1);
    expect(size).toBeLessThan(2);
    expect([y, cx, cy]).toEqual([5, 3, 4]);
    pass(300);
    expect(now()).toEqual([110, 5, 190, 3, 4, 2]);
    expect(vi.getTimerCount()).toBe(0);
    // And at once for a reader who asked for less motion.
    still = true;
    render(scene(10, 0, 1));
    // No turn is a whole turn from where it is now.
    expect(now()).toEqual([10, 5, 360, 3, 4, 1]);
  });
  test('lets a shape in it be pressed, and its name know where the shape is drawn', () => {
    const scene = (x: number) =>
      drawing(
        { tag: 'g', x, y: 40 },
        { tag: 'circle', depth: 2, cx: 10, cy: 10, r: 8, fill: 'signal', label: 'Go', press: true },
        { tag: 'text', x: 60, y: 52, text: 'Go' }
      );
    const { host, one, sent, render } = mounted(scene(50));
    const button = one('circle');
    expect(button.getAttribute('role')).toBe('button');
    expect(button.getAttribute('tabindex')).toBe('0');
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(sent).toHaveLength(1);
    // The words are on the shape where the group puts it, and leave it the pointer.
    expect(host.querySelector('text')?.hasAttribute('data-over')).toBe(true);
    render(scene(150));
    expect(host.querySelector('text')?.hasAttribute('data-over')).toBe(false);
  });
});

test('a moving handle cannot hide a second label under its own caption', () => {
  const scene = (cx: number, x = 99) => drawing(
    { tag: 'g', x: 1 },
    { tag: 'text', depth: 2, x: x - 1, y: 44, text: 'B', size: 'small' },
    { tag: 'circle', cx, cy: 50, r: 8, drag: true, dragX: [10, 190], label: 'Position' },
    { tag: 'text', x: cx, y: 37, text: 'A', size: 'small' }
  );
  const { host, render } = mounted(scene(100));
  const offsets = () => [...host.querySelectorAll('text')].map((el) => Number(el.getAttribute('dx')));
  expect(offsets()[0]).toBeLessThan(-10);
  expect(offsets()[1]).toBe(0);
  expect(host.querySelector('text')?.getAttribute('x')).toBe('98');
  render(scene(40));
  expect(offsets()).toEqual([0, 0]);
  render(scene(10, 9));
  expect(offsets()[0]).toBeGreaterThan(10);
});

test('a handle keeps its own centered text and a rotated annotation keeps its coordinates', () => {
  const { host } = mounted(drawing(
    { tag: 'text', x: 102, y: 45, rotate: 45, text: 'Q' },
    { tag: 'circle', cx: 100, cy: 50, r: 12, drag: true, label: 'Point' },
    { tag: 'text', x: 100, y: 53, text: 'P' }
  ));
  expect(host.querySelector('text[dx]')).toBeNull();
});

test('caption placement respects scaled text, hidden groups and hidden handles', () => {
  const scene = (opacity: number, handle = 1) => drawing(
    { tag: 'text', x: 99, y: 44, text: 'B', size: 'small' },
    { tag: 'g', x: 75, y: 44, scale: 0.25, opacity },
    { tag: 'text', x: 0, y: 0, depth: 2, text: 'WW' },
    { tag: 'circle', cx: 100, cy: 50, r: 8, drag: true, label: 'Point', opacity: handle },
    { tag: 'text', x: 100, y: 37, text: 'A', size: 'small' }
  );
  const { attr, render } = mounted(scene(1));
  expect(Number(attr('text', 'dx'))).toBeGreaterThan(10);
  render(scene(0));
  expect(Number(attr('text', 'dx'))).toBeLessThan(-10);
  render(scene(0, 0));
  expect(attr('text', 'dx')).toBeNull();
});

describe('a path', () => {
  test('is drawn from its steps, filled with ink unless it has a line around it', () => {
    const path = (more: Partial<ViewItem>) => {
      const { one } = mounted(drawing({ tag: 'path', d: 'M10 10l40 0a20 20 0 0 1 0 40z', ...more }));
      const el = one('path');
      return ['d', 'fill', 'data-fill', 'stroke', 'data-stroke'].map((name) => el.getAttribute(name));
    };
    const d = 'M10 10L50 10A20 20 0 0 1 50 50Z';
    expect(path({})).toEqual([d, expect.any(String), 'ink', null, null]);
    expect(path({ stroke: 'ink' })).toEqual([d, 'none', null, expect.any(String), 'ink']);
    expect(path({ fill: 'tint', stroke: 'signal' })).toEqual([d, expect.any(String), 'tint', expect.any(String), 'signal']);
    expect(path({ fill: '#ff0000' })).toEqual([d, '#ff0000', 'own', null, null]);
  });
  test('moves to its next frame when the steps are the same, and is there at once when not', () => {
    const scene = (d: string) => drawing({ tag: 'path', d, stroke: 'ink' });
    const { render, attr, one } = mounted(scene('M10 10L50 10'));
    const path = one('path');
    pass(1000);
    render(scene('M10 10L90 50'));
    expect(attr('path', 'd')).toBe('M10 10L50 10');
    pass(96);
    const [, , x, y] = numbers(attr('path', 'd'));
    expect(x).toBeGreaterThan(50);
    expect(x).toBeLessThan(90);
    expect(y).toBeGreaterThan(10);
    expect(y).toBeLessThan(50);
    pass(300);
    expect(attr('path', 'd')).toBe('M10 10L90 50');
    // The same steps written another way are the same steps.
    render(scene('M10 10l40 0'));
    expect(attr('path', 'd')).toBe('M10 10L90 50');
    pass(400);
    expect(attr('path', 'd')).toBe('M10 10L50 10');
    for (const d of ['M10 10Q50 0 90 50', 'M10 10L90 50L90 90', 'M10 10L50 10Z', 'M10 10A5 5 0 0 1 20 20']) {
      pass(1000);
      render(scene(d));
      expect(attr('path', 'd')).toBe(d);
    }
    // Which way an arc goes round is no amount to be half way between.
    pass(1000);
    render(scene('M10 10A5 5 0 1 0 20 20'));
    expect(attr('path', 'd')).toBe('M10 10A5 5 0 1 0 20 20');
    pass(1000);
    render(scene('M10 10A9 9 0 1 0 40 40'));
    expect(attr('path', 'd')).toBe('M10 10A5 5 0 1 0 20 20');
    pass(96);
    expect(numbers(attr('path', 'd')).slice(2, 7)).toEqual([expect.any(Number), expect.any(Number), 0, 1, 0]);
    pass(300);
    expect(attr('path', 'd')).toBe('M10 10A9 9 0 1 0 40 40');
    expect(one('path')).toBe(path);
  });
});

describe('an arc', () => {
  const arc = (from: number, to: number, more: Partial<ViewItem> = {}) =>
    drawing({ tag: 'arc', cx: 100, cy: 50, r: 40, from, to, ...more });
  test('is an open curve of ink on its circle, clockwise from the top or back', () => {
    const { one } = mounted(arc(0, 90));
    const el = one('path');
    expect(el.getAttribute('fill')).toBe('none');
    expect(el.hasAttribute('data-fill')).toBe(false);
    expect(el.getAttribute('data-stroke')).toBe('ink');
    // From the top, by way of the middle, to the right. One bend could not say which way round.
    expect(el.getAttribute('d')).toMatch(/^M100 10A40 40 0 0 1 [\d.]+ [\d.]+A40 40 0 0 1 140 50$/);
    const [, , ...mid] = numbers(el.getAttribute('d')).slice(0, 9);
    expect(mid.slice(5)).toEqual(near([100 + 40 * Math.SQRT1_2, 50 - 40 * Math.SQRT1_2]));
    const back = mounted(arc(90, 0, { stroke: 'signal', strokeWidth: 3 }));
    expect(back.attr('path', 'd')).toMatch(/^M140 50A40 40 0 0 0 [\d.]+ [\d.]+A40 40 0 0 0 100 10$/);
    expect(back.attr('path', 'data-stroke')).toBe('signal');
    expect(back.attr('path', 'stroke-width')).toBe('3');
    // A whole turn ends where it began, and is still drawn.
    const round = numbers(mounted(arc(0, 360)).attr('path', 'd'));
    expect(round.slice(7, 9)).toEqual(near([100, 90]));
    expect(round.slice(-2)).toEqual(near([100, 10]));
  });
  test('moves to its next angles, the short way round', () => {
    const { render, attr, one } = mounted(arc(350, 380));
    const el = one('path');
    const first = attr('path', 'd');
    pass(1000);
    render(arc(10, 100));
    expect(attr('path', 'd')).toBe(first);
    pass(96);
    // It starts near the top in between, and not at the bottom.
    const [x, y] = numbers(attr('path', 'd'));
    expect(y).toBeLessThan(12);
    expect(x).toBeGreaterThan(92);
    expect(x).toBeLessThan(108);
    pass(300);
    expect(numbers(attr('path', 'd')).slice(-2)).toEqual(near([100 + 40 * Math.sin((100 * Math.PI) / 180), 50 - 40 * Math.cos((100 * Math.PI) / 180)]));
    expect(one('path')).toBe(el);
  });
});

describe('how a shape looks', () => {
  const shapes: Partial<ViewItem>[] = [
    { tag: 'line', x1: 0, y1: 0, x2: 9, y2: 9, stroke: 'ink' },
    { tag: 'polyline', points: [[0, 0], [9, 9]], stroke: 'ink' },
    { tag: 'polygon', points: [[0, 0], [9, 9], [0, 9]], fill: 'ink' },
    { tag: 'rect', x: 0, y: 0, width: 9, height: 9, fill: 'ink' },
    { tag: 'circle', cx: 5, cy: 5, r: 4, fill: 'ink' },
    { tag: 'ellipse', cx: 5, cy: 5, rx: 4, ry: 2, fill: 'ink' },
    { tag: 'sector', cx: 5, cy: 5, r: 4, from: 0, to: 90, fill: 'ink' },
    { tag: 'path', d: 'M0 0L9 9', stroke: 'ink' },
    { tag: 'arc', cx: 5, cy: 5, r: 4, from: 0, to: 90 },
  ];
  test.each(shapes)('a $tag is dashed and seen through as it says, and plain when it says nothing', (shape) => {
    const { render, svg } = mounted(drawing(shape));
    const el = svg.firstElementChild as Element;
    const looks = () => ['stroke-dasharray', 'opacity', 'stroke-linecap'].map((name) => el.getAttribute(name));
    expect(looks()).toEqual([null, null, null]);
    // A gap is three quarters of its dash.
    render(drawing({ ...shape, dash: 6, opacity: 0.4 }));
    expect(looks()).toEqual(['6 4.5', '0.4', null]);
    render(drawing({ ...shape, dash: 2, opacity: 0 }));
    expect(looks()).toEqual(['2 1.5', '0', null]);
    render(drawing(shape));
    expect(looks()).toEqual([null, null, null]);
    expect(svg.firstElementChild).toBe(el);
  });
  test.each(shapes.filter((p) => ['line', 'polyline', 'path', 'arc'].includes(p.tag ?? '')))(
    'a $tag has round ends when it says so',
    (shape) => {
      const { render, svg } = mounted(drawing({ ...shape, cap: 'round' }));
      expect(svg.firstElementChild?.getAttribute('stroke-linecap')).toBe('round');
      render(drawing(shape));
      expect(svg.firstElementChild?.hasAttribute('stroke-linecap')).toBe(false);
    }
  );
});

describe('words in a drawing', () => {
  const words = (more: Partial<ViewItem> = {}) => drawing({ tag: 'text', x: 50, y: 40, text: 'North', ...more });
  test('have their middle at their place, or begin or end there', () => {
    const { render, attr } = mounted(words());
    expect(attr('text', 'text-anchor')).toBe('middle');
    render(words({ anchor: 'start' }));
    expect(attr('text', 'text-anchor')).toBe('start');
    render(words({ anchor: 'end' }));
    expect(attr('text', 'text-anchor')).toBe('end');
    render(words({ anchor: 'middle' }));
    expect(attr('text', 'text-anchor')).toBe('middle');
  });
  test('are bold, small or large, and as faint as they say', () => {
    const { render, one } = mounted(words());
    const text = one('text');
    const looks = () => ['data-size', 'data-weight', 'opacity'].map((name) => text.getAttribute(name));
    expect(looks()).toEqual([null, null, null]);
    render(words({ size: 'large', weight: 'bold', opacity: 0.5 }));
    expect(looks()).toEqual(['large', 'bold', '0.5']);
    render(words({ size: 'small' }));
    expect(looks()).toEqual(['small', null, null]);
    for (const rule of [
      "svg[data-primitive] text[data-size='small'] { --size: 0.875; }",
      "svg[data-primitive] text[data-size='large'] { --size: 1.35; }",
      'svg[data-primitive] text[data-weight] { font-weight: 700; }',
    ])
      expect(answerUiStyles).toContain(rule);
  });
  test('are code with every space of it when they say so', () => {
    const { render, one } = mounted(words({ code: true, text: 'a  b' }));
    const space = () => one('text').getAttributeNS('http://www.w3.org/XML/1998/namespace', 'space');
    expect(one('text').textContent).toBe('a  b');
    expect([one('text').hasAttribute('data-code'), space()]).toEqual([true, 'preserve']);
    render(words());
    expect([one('text').hasAttribute('data-code'), space()]).toEqual([false, null]);
    expect(answerUiStyles).toContain('text[data-code] { font-family: var(--tp-answer-ui-mono-used)');
    expect(answerUiStyles).toMatch(/--tp-answer-ui-mono-used: [^;]*ui-monospace/);
  });
  test('outside of one are bold or code as well', () => {
    const { render, one } = mounted([{ tag: 'text', depth: 0, text: 'a', weight: 'bold', code: true }]);
    const looks = () => ['data-weight', 'data-code'].map((name) => one('span').getAttribute(name));
    expect(looks()).toEqual(['bold', '']);
    render([{ tag: 'text', depth: 0, text: 'a' }]);
    expect(looks()).toEqual([null, null]);
    expect(answerUiStyles).toContain("span[data-primitive='text'][data-weight] { font-weight: 700; }");
  });
  test('turn about their own place, and take it with them on the way', () => {
    const { render, attr, one } = mounted(words());
    const text = one('text');
    expect(text.hasAttribute('transform')).toBe(false);
    render(words({ rotate: -90 }));
    expect(attr('text', 'transform')).toBe('rotate(0 50 40)');
    pass(1000);
    expect(attr('text', 'transform')).toBe('rotate(-90 50 40)');
    render(words({ rotate: 170, x: 150 }));
    expect(attr('text', 'transform')).toBe('rotate(-90 50 40)');
    pass(96);
    const [turn, x, y] = numbers(attr('text', 'transform'));
    // The short way from a quarter turn left to nearly half a turn: on through half a turn.
    expect(turn).toBeLessThan(-90);
    expect(turn).toBeGreaterThan(-190);
    expect(x).toBeGreaterThan(50);
    expect(x).toBeLessThan(150);
    expect(x).toBeCloseTo(Number(attr('text', 'x')), 2);
    expect(y).toBe(40);
    pass(300);
    expect(attr('text', 'transform')).toBe('rotate(-190 150 40)');
    render(words({ x: 150 }));
    expect(text.hasAttribute('transform')).toBe(false);
    expect(one('text')).toBe(text);
  });
});

test('a drawing fills its column up to a height that goes by its own form', () => {
  const { svg, render } = mounted(drawing());
  const tall = () => svg.style.getPropertyValue('--tall');
  expect(tall()).toBe('0.5000');
  render([{ tag: 'svg', depth: 0, width: 350, height: 400, label: 'Board' }]);
  expect(tall()).toBe('1.1429');
  render([{ tag: 'svg', depth: 0, width: 100, height: 900, label: 'Board' }]);
  expect(tall()).toBe('1.6000');
  expect(answerUiStyles).toContain('aspect-ratio: 1 / var(--tall, 1); max-height: max(330px, 480px * var(--tall, 0));');
});
