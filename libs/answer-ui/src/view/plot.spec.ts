// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  describePlot,
  drawPlot,
  plotPlace,
  plotTicks,
  plotTickTexts,
  type PlotItem,
} from './plot';

function must<T>(value: T | null | undefined): T {
  if (value == null) throw Error('Missing value');
  return value;
}
function fire(el: Element, type: string, init: Record<string, unknown> = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, init);
  el.dispatchEvent(event);
  return event;
}
const pointer = { pointerId: 7, isPrimary: true, button: 0 };
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const stall: PlotItem = {
  label: 'Stall speed against bank angle',
  xTitle: 'Bank angle (°)',
  yTitle: 'Stall speed (kt)',
  lines: [['Stall speed', [[0, 48], [30, 51.6], [45, 57.1], [60, 67.9]]]],
  rules: [['Approach', 'y', 65, 'warn']],
  mark: 45,
  scrub: true,
  slide: [0, 60, 120],
  xMin: 0,
  xMax: 60,
  yMin: 40,
  yMax: 70,
};
const loading: PlotItem = {
  label: 'Loading against the envelope',
  xTitle: 'CG (in aft of datum)',
  yTitle: 'Weight (lb)',
  areas: [
    ['Normal', [[35, 1500], [35, 1950], [41, 2550], [47.3, 2550], [47.3, 1500]], 'good'],
    ['Utility', [[35, 1500], [35, 1950], [37.5, 2200], [40.5, 2200], [40.5, 1500]], 'info'],
  ],
  dots: [['Landing', 40.5, 2140]],
  rules: [['Max gross', 'y', 2550, 'bad']],
  handle: [41.2, 2300],
  drag: true,
  grid: [34, 48, 140, 1400, 2700, 130],
  xMin: 34,
  xMax: 48,
  yMin: 1400,
  yMax: 2700,
};

function draw(
  item: PlotItem,
  { tag = 'figure', disabled }: { tag?: 'figure' | 'div'; disabled?: boolean } = {}
) {
  const el = document.body.appendChild(document.createElement(tag));
  const mark = vi.fn<(n: number) => void>();
  const drag = vi.fn<(nx: number, ny: number) => void>();
  const again = (next: PlotItem, off = disabled) =>
    drawPlot(el, next, { mark, drag }, { disabled: off });
  again(item);
  const q = <T extends Element = Element>(selector: string) =>
    must(el.querySelector<T>(selector));
  const all = (selector: string) => Array.from(el.querySelectorAll(selector));
  const texts = (selector: string) => all(selector).map((node) => node.textContent);
  /** The box the axes enclose, in the units of the picture. */
  const frame = () => {
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((key) =>
      Number(q('.xy-field').getAttribute(key))
    );
    // It has 2 px around it, for a line along the edge.
    return { left: x + 2, top: y + 2, across: width - 4, down: height - 4 };
  };
  /** A place on the page, from parts of the way along the axes. */
  const at = (x: number, y: number) => {
    const { left, top, across, down } = frame();
    return { clientX: left + x * across, clientY: top + (1 - y) * down };
  };
  return { el, mark, drag, again, q, all, texts, frame, at };
}

describe('what is on the page', () => {
  test('a figure with its title, the picture, and the same in words', () => {
    const { el, q, texts } = draw(stall);
    expect(el.classList.contains('xy')).toBe(true);
    expect(Array.from(el.children, (child) => child.localName + '.' + child.className)).toEqual([
      'figcaption.xy-title',
      'div.xy-y',
      'div.xy-pic',
      'div.xy-x',
      'div.xy-key',
      'div.xy-read',
      'p.xy-said',
    ]);
    expect(q('.xy-title').textContent).toBe('Stall speed against bank angle');
    // The title of the y axis is above it, and reads from left to right.
    expect(q('.xy-y').textContent).toBe('Stall speed (kt)');
    expect(q('.xy-x').textContent).toBe('Bank angle (°)');
    expect(q<HTMLElement>('.xy-pic').dir).toBe('ltr');
    expect(Array.from(q('.xy-pic').children, (child) => child.localName)).toEqual(['input', 'svg']);
    expect(q('svg').getAttribute('viewBox')).toBe('0 0 360 270');
    expect(q('svg').namespaceURI).toBe('http://www.w3.org/2000/svg');
    // The drawing is for the eye. The words are for everyone else.
    expect(q('svg > g').getAttribute('aria-hidden')).toBe('true');
    expect(q('.xy-said').textContent).toBe(describePlot(stall));
    expect(texts('.xy-tick')).toEqual(['40', '50', '60', '70', '0', '20', '40', '60']);
  });

  test('in any other element it is a group with a name', () => {
    const { el, q } = draw(stall, { tag: 'div' });
    expect(el.getAttribute('role')).toBe('group');
    expect(el.getAttribute('aria-label')).toBe('Stall speed against bank angle');
    expect(q('.xy-title').localName).toBe('div');
    expect(draw(stall).el.hasAttribute('role')).toBe(false);
  });

  test('axes without a title have none', () => {
    const { q } = draw({ ...stall, xTitle: undefined, yTitle: undefined });
    expect(q<HTMLElement>('.xy-y').hidden).toBe(true);
    expect(q<HTMLElement>('.xy-x').hidden).toBe(true);
  });

  test('lines, regions, points and lines across', () => {
    const { q, all, texts } = draw({
      ...loading,
      lines: [
        ['Forward', [[35, 1500], [35, 1950], [41, 2550]]],
        ['Aft', [[47.3, 1500], [47.3, 2550]], '#aabbcc'],
        ['Alone', [[44, 2000]], 'bad'],
      ],
      rules: [['Max gross', 'y', 2550, 'bad'], ['Datum', 'x', 40], ['Far', 'y', 9000]],
    });
    expect(all('.xy-lines > *').map((node) => node.localName)).toEqual(['polyline', 'polyline', 'circle']);
    for (const line of all('.xy-lines polyline'))
      expect(line.getAttribute('points')).toMatch(/^\d+(\.\d)?,\d+(\.\d)?( \d+(\.\d)?,\d+(\.\d)?)+$/);
    expect(all('.xy-lines > *').map((node) => [node.getAttribute('data-series'), node.getAttribute('data-paint')])).toEqual([
      ['0', null],
      [null, 'own'],
      [null, 'bad'],
    ]);
    expect(q<SVGElement>('.xy-lines polyline:nth-child(2)').style.getPropertyValue('--own')).toBe('#aabbcc');
    expect(all('.xy-areas polygon').map((node) => node.getAttribute('data-paint'))).toEqual(['good', 'info']);
    expect(must(q('.xy-areas polygon').getAttribute('points')).split(' ')).toHaveLength(5);
    expect(all('.xy-dots circle')).toHaveLength(1);
    // What is outside the axes is not drawn.
    const rules = all('.xy-rules line');
    expect(rules).toHaveLength(2);
    expect(rules[0].getAttribute('y1')).toBe(rules[0].getAttribute('y2'));
    expect(rules[1].getAttribute('x1')).toBe(rules[1].getAttribute('x2'));
    expect(rules[0].getAttribute('data-paint')).toBe('bad');
    expect(texts(".xy-name[data-kind='rule']")).toEqual(['Max gross', 'Datum']);
    expect(texts(".xy-name[data-kind='dot']")).toEqual(['Landing']);
    expect(texts(".xy-name[data-kind='line']")).toEqual(['Forward', 'Aft', 'Alone']);
    expect(texts(".xy-name[data-kind='area']")).toEqual(['Normal', 'Utility']);
  });

  test('a region that goes one way is filled down to the foot', () => {
    const { q, frame } = draw({
      label: 'Profile',
      areas: [['Terrain', [[0, 900], [6, 1650], [18, 400]]]],
      xMin: 0,
      xMax: 20,
      yMin: 0,
      yMax: 4000,
    });
    const corners = must(q('polygon').getAttribute('points')).split(' ');
    expect(corners).toHaveLength(5);
    const { down } = frame();
    expect(corners.slice(3).map((corner) => Number(corner.split(',')[1]))).toEqual([down, down]);
  });

  test('nothing an answer wrote is markup, an attribute of its own or a style', () => {
    const bad = '<img src=x onerror=alert(1)> " onload="x';
    const { el, all, texts } = draw({
      label: bad,
      xTitle: bad,
      yTitle: bad,
      lines: [[bad, [[0, 1], [5, 9]]], ['b', [[0, 2], [5, 3]]]],
      areas: [[bad, [[0, 0], [5, 0], [5, 9], [0, 9]]]],
      dots: [[bad, 1, 2]],
      rules: [[bad, 'y', 4]],
      mark: 2,
      xMin: 0,
      xMax: 5,
      yMin: 0,
      yMax: 10,
    });
    expect(el.querySelector('img')).toBeNull();
    expect(texts('.xy-title')).toEqual([bad]);
    const names = new Set(all('*').flatMap((node) => node.getAttributeNames()));
    for (const name of names)
      expect([
        'class', 'dir', 'type', 'min', 'max', 'step', 'hidden', 'disabled', 'viewBox', 'aria-hidden',
        'aria-label', 'aria-valuetext', 'visibility', 'display', 'x', 'y', 'width', 'height', 'x1',
        'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'points', 'text-anchor', 'data-kind', 'data-paint',
        'data-series', 'data-dash', 'data-scrub', 'style',
      ]).toContain(name);
    for (const node of all('[style]')) expect(node.getAttribute('style')).toMatch(/^--own: #[0-9a-f]{6};$/);
    expect(el.getAttribute('style')).toMatch(/^--xy-left: \d+px; --xy-right: \d+px;$/);
    expect(all('svg *').filter((node) => !['g', 'svg', 'line', 'text', 'polyline', 'polygon', 'circle', 'rect'].includes(node.localName))).toEqual([]);
  });
});

describe('names', () => {
  test('one line that the titles already name has no name of its own', () => {
    const { texts, q } = draw({ ...stall, mark: undefined, scrub: undefined, slide: undefined });
    expect(texts(".xy-name[data-kind='line']")).toEqual([]);
    expect(q<HTMLElement>('.xy-key').hidden).toBe(true);
  });

  test('lines have their names at their ends', () => {
    const { all } = draw({
      label: 'Takeoff distance',
      lines: [
        ['2,550 lb', [[0, 1465], [40, 1945]]],
        ['2,400 lb', [[0, 1275], [40, 1685]]],
        ['2,200 lb', [[0, 1055], [40, 1380]], 'good'],
      ],
      xMin: 0,
      xMax: 40,
      yMin: 1000,
      yMax: 2000,
    });
    const names = all(".xy-name[data-kind='line']");
    expect(names.map((name) => name.textContent)).toEqual(['2,550 lb', '2,400 lb', '2,200 lb']);
    expect(names.map((name) => name.getAttribute('data-series'))).toEqual(['0', '1', null]);
    expect(names[2].getAttribute('data-paint')).toBe('good');
    // Named where they end, they need no dashes to tell them apart.
    expect(all('[data-dash]')).toEqual([]);
    const heights = names.map((name) => Number(name.getAttribute('y')));
    expect(heights).toEqual([...heights].sort((a, b) => a - b));
    for (let i = 1; i < heights.length; i++) expect(heights[i] - heights[i - 1]).toBeGreaterThanOrEqual(14);
  });

  test('names that end at the same height do not lie on each other', () => {
    const { all } = draw({
      label: 'Close',
      lines: [
        ['First', [[0, 1], [10, 50]]],
        ['Second', [[0, 9], [10, 50.2]]],
        ['Third', [[0, 30], [10, 50.4]]],
      ],
      xMin: 0,
      xMax: 10,
      yMin: 0,
      yMax: 60,
    });
    const heights = all(".xy-name[data-kind='line']").map((name) => Number(name.getAttribute('y'))).sort((a, b) => a - b);
    expect(heights[1] - heights[0]).toBeGreaterThanOrEqual(14);
    expect(heights[2] - heights[1]).toBeGreaterThanOrEqual(14);
  });

  test('names too long for the side of the plot go into a key, and the lines differ in dash', () => {
    const lines: PlotItem['lines'] = [
      ['Median response time', [[0, 10], [10, 80]]],
      ['95th percentile response time', [[0, 30], [10, 400]]],
    ];
    const base = { label: 'Latency', lines, xMin: 0, xMax: 10, yMin: 0, yMax: 400 };
    const { q, all, texts, again } = draw(base);
    expect(texts(".xy-name[data-kind='line']")).toEqual([]);
    expect(q<HTMLElement>('.xy-key').hidden).toBe(false);
    expect(all('.xy-key span').map((key) => [key.textContent, key.getAttribute('data-kind'), key.getAttribute('data-series')])).toEqual([
      ['Median response time', 'line', '0'],
      ['95th percentile response time', 'line', '1'],
    ]);
    // The second line is dashed, in the picture and in the key.
    expect(all('.xy-lines polyline').map((line) => line.getAttribute('data-dash'))).toEqual([null, '1']);
    expect(all('.xy-key span').map((key) => key.getAttribute('data-dash'))).toEqual([null, '1']);
    // Also where an answer chose the colors.
    again({ ...base, lines: [lines[0], [lines[1][0], lines[1][1], 'info']] });
    expect(all('.xy-lines polyline').map((line) => [line.getAttribute('data-paint'), line.getAttribute('data-dash')])).toEqual([[null, null], ['info', '1']]);
    // With a mark, the row of values names them.
    again({ ...base, mark: 5 });
    expect(q<HTMLElement>('.xy-key').hidden).toBe(true);
    expect(all('.xy-read > span').map((cell) => cell.getAttribute('data-dash'))).toEqual([null, null, '1']);
    expect(texts('.xy-read > span > span')).toEqual(['', 'Median response time', '95th percentile response time']);
  });

  test('a region too small for its name is named in the key', () => {
    const { texts, all } = draw({
      label: 'Envelope',
      areas: [
        ['Normal operating range', [[0, 0], [10, 0], [10, 10], [0, 10]], 'good'],
        ['Caution range', [[9.6, 0], [10, 0], [10, 10], [9.6, 10]], 'warn'],
      ],
      xMin: 0,
      xMax: 10,
      yMin: 0,
      yMax: 10,
    });
    expect(texts(".xy-name[data-kind='area']")).toEqual(['Normal operating range']);
    expect(all('.xy-key span').map((key) => [key.textContent, key.getAttribute('data-kind'), key.getAttribute('data-paint')])).toEqual([
      ['Caution range', 'area', 'warn'],
    ]);
  });

  test('no name lies on another, on a point or outside the picture', () => {
    const { all, frame } = draw({
      ...loading,
      dots: [
        ['Landing', 40.5, 2140],
        ['Takeoff', 40.7, 2160],
        ['Zero fuel', 40.6, 2120],
        ['Corner', 48, 2700],
        ['Origin', 34, 1400],
      ],
    });
    const { left, top, down } = frame();
    const boxes = all('.xy-name').map((name) => {
      const wide = must(name.textContent).length * 6.7;
      const x = Number(name.getAttribute('x'));
      const y = Number(name.getAttribute('y'));
      const anchor = name.getAttribute('text-anchor');
      const from = anchor === 'start' ? x : anchor === 'end' ? x - wide : x - wide / 2;
      return { name: name.textContent, box: [from, y - 11, from + wide, y + 4] };
    });
    expect(boxes.length).toBeGreaterThan(7);
    for (const { name, box } of boxes) {
      expect(box[0], String(name)).toBeGreaterThanOrEqual(left - 2);
      expect(box[2], String(name)).toBeLessThanOrEqual(360);
      expect(box[1], String(name)).toBeGreaterThanOrEqual(0);
      expect(box[3], String(name)).toBeLessThanOrEqual(top + down + 3);
    }
    const lying = boxes.flatMap((a, i) =>
      boxes.slice(i + 1).flatMap((b) =>
        a.box[0] < b.box[2] && a.box[2] > b.box[0] && a.box[1] < b.box[3] && a.box[3] > b.box[1]
          ? [a.name + ' on ' + b.name]
          : []
      )
    );
    expect(lying).toEqual([]);
  });
});

describe('the mark', () => {
  test('points at an x value and says what every line is there', () => {
    const { q, all, texts } = draw({
      ...stall,
      scrub: undefined,
      slide: undefined,
      lines: [...(stall.lines ?? []), ['Short', [[0, 44], [30, 46]], 'info']],
    });
    expect(q('.xy-mark').hasAttribute('display')).toBe(false);
    expect(q('.xy-pole').getAttribute('x1')).toBe(q('.xy-pole').getAttribute('x2'));
    expect(q('.xy-flag text').textContent).toBe('45°');
    // One point for each line that is there.
    expect(all('.xy-at circle')).toHaveLength(1);
    expect(texts('.xy-read > span')).toEqual(['Bank angle45°', 'Stall speed57.1 kt', 'Short–']);
    expect(q('.xy-read').getAttribute('aria-hidden')).toBe('true');
    expect(q<HTMLElement>('.xy-read').hidden).toBe(false);
    // It does not move: there is nothing to slide.
    const input = q<HTMLInputElement>('input');
    expect([input.hidden, input.disabled]).toEqual([true, true]);
    expect(q('.xy-knob').getAttribute('display')).toBe('none');
    expect(q('svg').hasAttribute('data-scrub')).toBe(false);
  });

  test('a plot without one has no pole, flag or row of values', () => {
    const { q } = draw(loading);
    expect(q('.xy-mark').getAttribute('display')).toBe('none');
    expect(q('.xy-ends').getAttribute('display')).toBe('none');
    expect(q<HTMLElement>('.xy-read').hidden).toBe(true);
  });

  test('values between two points are on the straight line between them', () => {
    const { texts, again } = draw({ ...stall, mark: 37.5 });
    // Halfway from 51.6 to 57.1.
    expect(texts('.xy-read b')).toEqual(['37.5°', '54.4 kt']);
    again({ ...stall, mark: 37.5, yMin: 50, yMax: 60 });
    expect(texts('.xy-read b')).toEqual(['37.5°', '54.4 kt']);
  });

  test('says an amount as the answer has it, so that it agrees with a number beside the plot', () => {
    const at = (points: [number, number][], mark: number) =>
      draw({ label: 'Load', lines: [['', points]], mark, xMin: 0, xMax: 10, yMin: 0, yMax: 1200 }).texts('.xy-read b')[1];
    const line = (...values: number[]) => values.map((value, i): [number, number] => [i * 5, value]);
    // Written with a decimal, or two, or three. Whole amounts stay whole.
    expect(at(line(20, 62.5, 90), 5)).toBe('62.5');
    expect(at(line(20, 62.25, 90), 5)).toBe('62.25');
    expect(at(line(20, 62.125, 90), 5)).toBe('62.125');
    expect(at(line(20, 62, 90.5), 5)).toBe('62');
    // Worked out, it has as many as leave three figures, and at least one under a thousand.
    expect(at(line(1 / 3, 200 / 3, 90), 5)).toBe('66.7');
    expect(at(line(1 / 3, 500 / 3, 90), 5)).toBe('166.7');
    expect(at(line(1 / 3, 3400 / 3, 90), 5)).toBe('1,133');
    // Between two points it is as fine as the line.
    expect(at(line(20, 61, 90), 2.5)).toBe('41');
    expect(at(line(20.5, 61.5, 90), 2.5)).toBe('41');
    expect(at(line(20.5, 61.6, 90), 2.5)).toBe('41.1');
    // A step that a sum of tenths missed by a hair is still at the point.
    expect(at([[0, 1 / 3], [0.1 + 0.2, 62.25], [10, 90]], 0.3)).toBe('62.25');
  });

  test('on log axes the line between two points is straight on the page', () => {
    const { texts } = draw({
      label: 'Growth',
      lines: [['n²', [[10, 100], [1000, 1e6]]]],
      mark: 100,
      logX: true,
      logY: true,
      xMin: 10,
      xMax: 1000,
      yMin: 100,
      yMax: 1e6,
    });
    expect(texts('.xy-read b')).toEqual(['100', '10,000']);
  });

  test('a slider moves it: a range input with a name and all values in words', () => {
    const { q, mark } = draw(stall);
    const input = q<HTMLInputElement>('input.xy-slide');
    expect(input.type).toBe('range');
    expect([input.hidden, input.disabled, input.min, input.max, input.step, input.value]).toEqual([
      false, false, '0', '120', '1', '90',
    ]);
    expect(input.getAttribute('aria-label')).toBe('Bank angle, Stall speed against bank angle');
    expect(input.getAttribute('aria-valuetext')).toBe('45°, Stall speed 57.1 kt');
    expect(q('.xy-knob').hasAttribute('display')).toBe(false);
    expect(q('svg').hasAttribute('data-scrub')).toBe(true);
    // The arrow keys, Home and End are those of the input.
    input.value = '91';
    fire(input, 'input');
    expect(mark).toHaveBeenLastCalledWith(91);
    input.value = '0';
    fire(input, 'input');
    expect(mark).toHaveBeenLastCalledWith(0);
    input.value = '120';
    fire(input, 'input');
    expect(mark).toHaveBeenLastCalledWith(120);
    expect(mark).toHaveBeenCalledTimes(3);
  });

  test('a pointer slides it, from anywhere in the picture', () => {
    const { q, mark, at, again } = draw(stall);
    const svg = q('svg');
    const down = fire(svg, 'pointerdown', { ...pointer, ...at(0.25, 0.5) });
    expect(down.defaultPrevented).toBe(true);
    expect(mark).toHaveBeenLastCalledWith(30);
    expect(document.activeElement).toBe(q('input'));
    fire(svg, 'pointermove', { ...pointer, ...at(0.5, 0.9) });
    expect(mark).toHaveBeenLastCalledWith(60);
    // The same step is asked for once, also when the answer is behind.
    fire(svg, 'pointermove', { ...pointer, ...at(0.501, 0.1) });
    expect(mark).toHaveBeenCalledTimes(2);
    // Another finger does not move it.
    fire(svg, 'pointermove', { ...pointer, pointerId: 8, ...at(0.9, 0.5) });
    expect(mark).toHaveBeenCalledTimes(2);
    // It stops at the ends.
    fire(svg, 'pointermove', { ...pointer, ...at(1.4, 0.5) });
    expect(mark).toHaveBeenLastCalledWith(120);
    fire(svg, 'pointermove', { ...pointer, ...at(-0.3, 0.5) });
    expect(mark).toHaveBeenLastCalledWith(0);
    fire(svg, 'pointerup', pointer);
    fire(svg, 'pointermove', { ...pointer, ...at(0.7, 0.5) });
    expect(mark).toHaveBeenCalledTimes(4);
    // A press where the mark already is asks for nothing.
    again({ ...stall, mark: 30 });
    fire(svg, 'pointerdown', { ...pointer, ...at(0.5, 0.5) });
    expect(mark).toHaveBeenCalledTimes(4);
    fire(svg, 'pointercancel', pointer);
    // And a press back where it was before does ask, though it was asked for then.
    fire(svg, 'pointerdown', { ...pointer, ...at(0, 0.5) });
    expect(mark).toHaveBeenCalledTimes(5);
    expect(mark).toHaveBeenLastCalledWith(0);
  });

  test('only the first button of the first pointer takes hold', () => {
    const { q, mark, at } = draw(stall);
    fire(q('svg'), 'pointerdown', { ...pointer, button: 2, ...at(0.25, 0.5) });
    fire(q('svg'), 'pointerdown', { ...pointer, isPrimary: false, ...at(0.25, 0.5) });
    expect(mark).not.toHaveBeenCalled();
  });

  test('it slides along its steps, which need not be the whole axis', () => {
    const { q, mark, at } = draw({ ...stall, xMin: -20, xMax: 80, slide: [10, 50, 4], mark: 20 });
    expect(q<HTMLInputElement>('input').value).toBe('1');
    // -20 to 80: halfway is 30, the third of five places.
    fire(q('svg'), 'pointerdown', { ...pointer, ...at(0.5, 0.5) });
    expect(mark).toHaveBeenLastCalledWith(2);
    fire(q('svg'), 'pointermove', { ...pointer, ...at(0.05, 0.5) });
    expect(mark).toHaveBeenLastCalledWith(0);
    fire(q('svg'), 'pointermove', { ...pointer, ...at(0.74, 0.5) });
    expect(mark).toHaveBeenLastCalledWith(4);
  });

  test('on a log axis the steps are equal ratios', () => {
    const item: PlotItem = {
      label: 'Growth',
      lines: [['n', [[1, 1], [10000, 10000]]]],
      mark: 100,
      scrub: true,
      slide: [1, 10000, 100],
      logX: true,
      logY: true,
      xMin: 1,
      xMax: 10000,
      yMin: 1,
      yMax: 10000,
    };
    const { q, mark, at, again } = draw(item);
    expect(q<HTMLInputElement>('input').value).toBe('50');
    fire(q('svg'), 'pointerdown', { ...pointer, ...at(0.25, 0.5) });
    expect(mark).toHaveBeenLastCalledWith(25);
    fire(q('svg'), 'pointerup', pointer);
    // Step 1 and its amount, 1.096, as the guest rounds it.
    again({ ...item, mark: plotPlace(1, 10000, 100, 1, true) });
    expect(q<HTMLInputElement>('input').value).toBe('1');
    expect(q('.xy-flag text').textContent).toBe('1.1');
  });
});

describe('the handle', () => {
  test('is a slider both ways, with its place in words', () => {
    const { q } = draw(loading);
    const handle = q('.xy-handle');
    expect(handle.parentElement).toBe(q('svg'));
    expect(handle.closest('[aria-hidden]')).toBeNull();
    expect(Object.fromEntries(handle.getAttributeNames().sort().map((name) => [name, handle.getAttribute(name)]))).toEqual({
      'aria-label': 'Loading against the envelope',
      'aria-roledescription': '2D slider',
      'aria-valuemax': '140',
      'aria-valuemin': '0',
      'aria-valuenow': '72',
      'aria-valuetext': 'CG 41.2 in aft of datum, Weight 2,300 lb, inside Normal',
      class: 'xy-handle',
      'data-move': '',
      role: 'slider',
      tabindex: '0',
    });
    expect(Array.from(handle.children, (child) => child.getAttribute('class'))).toEqual(['xy-reach', 'xy-ring', 'xy-grip']);
    // What a hand takes hold of is 36 px across.
    expect(q('.xy-reach').getAttribute('r')).toBe('18');
  });

  test('says which regions it is in', () => {
    const { q, again } = draw({ ...loading, handle: [38, 2000] });
    expect(q('.xy-handle').getAttribute('aria-valuetext')).toBe('CG 38 in aft of datum, Weight 2,000 lb, inside Normal and Utility');
    again({ ...loading, handle: [46, 2650] });
    expect(q('.xy-handle').getAttribute('aria-valuetext')).toBe('CG 46 in aft of datum, Weight 2,650 lb, outside every area');
  });

  test('one that does not move is a point and nothing more', () => {
    const { q, drag } = draw({ ...loading, drag: undefined, grid: undefined });
    const handle = q('.xy-handle');
    expect(handle.getAttributeNames()).toEqual(['class']);
    fire(handle, 'keydown', { key: 'ArrowRight' });
    fire(q('.xy-grip'), 'pointerdown', pointer);
    expect(drag).not.toHaveBeenCalled();
    expect(draw(stall).q('.xy-handle').getAttribute('display')).toBe('none');
  });

  test.each([
    ['ArrowRight', {}, [73, 90]],
    ['ArrowLeft', {}, [71, 90]],
    ['ArrowUp', {}, [72, 91]],
    ['ArrowDown', {}, [72, 89]],
    ['ArrowRight', { shiftKey: true }, [82, 90]],
    ['ArrowDown', { shiftKey: true }, [72, 80]],
    ['PageUp', {}, [72, 100]],
    ['PageDown', {}, [72, 80]],
    ['Home', {}, [0, 90]],
    ['End', {}, [140, 90]],
  ])('%s %j moves it to step %j', (key, more, to) => {
    const { q, drag } = draw(loading);
    const event = fire(q('.xy-handle'), 'keydown', { key, ...more });
    expect(drag).toHaveBeenCalledExactlyOnceWith(...to);
    expect(event.defaultPrevented).toBe(true);
  });

  test('other keys are left alone, and it stops at the edges', () => {
    const { q, drag, again } = draw(loading);
    for (const key of ['a', 'Tab', 'Enter', ' ', 'toString'])
      expect(fire(q('.xy-handle'), 'keydown', { key }).defaultPrevented).toBe(false);
    expect(fire(q('.xy-handle'), 'keydown', { key: 'ArrowUp', ctrlKey: true }).defaultPrevented).toBe(false);
    again({ ...loading, handle: [48, 2700] });
    fire(q('.xy-handle'), 'keydown', { key: 'ArrowRight' });
    fire(q('.xy-handle'), 'keydown', { key: 'ArrowUp', shiftKey: true });
    fire(q('.xy-handle'), 'keydown', { key: 'End' });
    expect(drag).not.toHaveBeenCalled();
    fire(q('.xy-handle'), 'keydown', { key: 'ArrowLeft', shiftKey: true });
    expect(drag).toHaveBeenCalledExactlyOnceWith(130, 130);
  });

  test('a pointer drags it, and it keeps its distance from the pointer', () => {
    const { q, drag, frame, again } = draw(loading);
    const { across, down } = frame();
    const grip = q('.xy-grip');
    const [x, y] = [Number(grip.getAttribute('cx')) + 3, Number(grip.getAttribute('cy')) - 2];
    const press = fire(grip, 'pointerdown', { ...pointer, clientX: x, clientY: y });
    expect(press.defaultPrevented).toBe(true);
    expect(drag).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(q('.xy-handle'));
    fire(q('svg'), 'pointermove', { ...pointer, clientX: x + (across / 140) * 5, clientY: y - (down / 130) * 2 });
    expect(drag).toHaveBeenLastCalledWith(77, 92);
    // The answer has not caught up, and the pointer goes back.
    fire(q('svg'), 'pointermove', { ...pointer, clientX: x, clientY: y });
    expect(drag).toHaveBeenLastCalledWith(72, 90);
    fire(q('svg'), 'pointermove', { ...pointer, clientX: x + 0.2, clientY: y });
    expect(drag).toHaveBeenCalledTimes(2);
    // Out of the picture, it stays on the axes.
    fire(q('svg'), 'pointermove', { ...pointer, clientX: 5000, clientY: -5000 });
    expect(drag).toHaveBeenLastCalledWith(140, 130);
    fire(q('svg'), 'lostpointercapture', pointer);
    fire(q('svg'), 'pointermove', { ...pointer, clientX: x, clientY: y });
    expect(drag).toHaveBeenCalledTimes(3);
    // A press beside it moves nothing: this plot has no mark to slide.
    again(loading);
    fire(q('svg'), 'pointerdown', { ...pointer, clientX: 100, clientY: 100 });
    fire(q('svg'), 'pointermove', { ...pointer, clientX: 150, clientY: 100 });
    expect(drag).toHaveBeenCalledTimes(3);
  });

  test('a finger on it does not scroll the page, and one beside it does', () => {
    const { q, again } = draw(loading);
    const touch = (el: Element, touches = 1) =>
      fire(el, 'touchstart', { touches: Array(touches).fill({}) }).defaultPrevented;
    expect(touch(q('.xy-grip'))).toBe(true);
    expect(touch(q('.xy-reach'))).toBe(true);
    expect(touch(q('svg'))).toBe(false);
    // Two fingers zoom the page.
    expect(touch(q('.xy-grip'), 2)).toBe(false);
    again({ ...loading, drag: undefined, grid: undefined });
    expect(touch(q('.xy-grip'))).toBe(false);
    again(loading, true);
    expect(touch(q('.xy-grip'))).toBe(false);
  });

  test('with a mark as well, the handle is dragged and the rest slides the mark', () => {
    const item: PlotItem = { ...stall, handle: [30, 55], drag: true, grid: [0, 60, 60, 40, 70, 30] };
    const { q, mark, drag, at } = draw(item);
    const grip = q('.xy-grip');
    const from = { clientX: Number(grip.getAttribute('cx')), clientY: Number(grip.getAttribute('cy')) };
    fire(grip, 'pointerdown', { ...pointer, ...from });
    fire(q('svg'), 'pointermove', { ...pointer, ...at(1, 1) });
    fire(q('svg'), 'pointerup', pointer);
    expect(drag).toHaveBeenCalledExactlyOnceWith(60, 30);
    expect(mark).not.toHaveBeenCalled();
    fire(q('svg'), 'pointerdown', { ...pointer, ...at(1, 1) });
    expect(mark).toHaveBeenCalledExactlyOnceWith(120);
    expect(drag).toHaveBeenCalledTimes(1);
  });

  test('steps that an answer rounded alike do not hold it in place', () => {
    // Two steps of a fine log grid have the same amount to four figures.
    const item: PlotItem = {
      label: 'Fine',
      dots: [['Here', 1, 1]],
      handle: [1, 1],
      drag: true,
      grid: [1, 1.001, 100, 1, 10, 100],
      logX: true,
      logY: true,
      xMin: 1,
      xMax: 1.001,
      yMin: 1,
      yMax: 10,
    };
    expect(plotPlace(1, 1.001, 100, 30, true)).toBe(plotPlace(1, 1.001, 100, 31, true));
    const { q, drag, again } = draw(item);
    for (let n = 1; n <= 40; n++) {
      fire(q('.xy-handle'), 'keydown', { key: 'ArrowRight' });
      expect(drag).toHaveBeenLastCalledWith(n, 0);
      again({ ...item, handle: [plotPlace(1, 1.001, 100, n, true), 1] });
    }
  });
});

describe('from frame to frame', () => {
  test('the elements stay the ones they were', () => {
    const { el, q, all, again } = draw(stall);
    const kept = ['.xy-title', '.xy-pic', 'input', 'svg', '.xy-handle', '.xy-lines polyline', '.xy-flag text', '.xy-said', '.xy-read > span'].map((selector) => q(selector));
    const now = () => ['.xy-title', '.xy-pic', 'input', 'svg', '.xy-handle', '.xy-lines polyline', '.xy-flag text', '.xy-said', '.xy-read > span'].map((selector) => q(selector));
    q<HTMLInputElement>('input').focus();
    again({ ...stall, mark: 60, lines: [['Stall speed', [[0, 53], [60, 75]]]], yMax: 80 });
    expect(now()).toEqual(kept);
    for (const [i, node] of now().entries()) expect(node).toBe(kept[i]);
    expect(document.activeElement).toBe(q('input'));
    expect(el.children).toHaveLength(7);
    // Something else entirely, in the same element.
    again({ ...loading, lines: [['A', [[35, 1500], [47, 2500]]], ['B', [[35, 1600], [47, 2600]]], ['C', [[40, 2000]]]] });
    for (const [i, node] of now().slice(0, 6).entries()) expect(node).toBe(kept[i]);
    expect(all('.xy-lines > *').map((node) => node.localName)).toEqual(['polyline', 'polyline', 'circle']);
    again(stall);
    expect(q('.xy-lines polyline')).toBe(kept[5]);
    expect(all('.xy-lines > *')).toHaveLength(1);
    expect(all('.xy-areas > *')).toHaveLength(0);
    expect(all('.xy-dots > *')).toHaveLength(0);
  });

  test('what changed is moved and rewritten in place', () => {
    const { q, texts, again } = draw(stall);
    const before = {
      points: q('polyline').getAttribute('points'),
      pole: q('.xy-pole').getAttribute('x1'),
      said: q('.xy-said').textContent,
    };
    again({
      ...stall,
      label: 'Stall speed at 2,550 lb',
      lines: [['Stall speed', [[0, 53], [30, 57], [45, 63], [60, 75]]]],
      mark: 60,
      yMax: 80,
    });
    expect(q('.xy-title').textContent).toBe('Stall speed at 2,550 lb');
    expect(q('polyline').getAttribute('points')).not.toBe(before.points);
    expect(Number(q('.xy-pole').getAttribute('x1'))).toBeGreaterThan(Number(before.pole));
    expect(q('.xy-flag text').textContent).toBe('60°');
    expect(texts('.xy-read b')).toEqual(['60°', '75 kt']);
    expect(q<HTMLInputElement>('input').value).toBe('120');
    expect(q('input').getAttribute('aria-valuetext')).toBe('60°, Stall speed 75 kt');
    expect(q('input').getAttribute('aria-label')).toBe('Bank angle, Stall speed at 2,550 lb');
    expect(q('.xy-said').textContent).not.toBe(before.said);
    expect(q('.xy-said').textContent).toContain('Marked: Bank angle 60°: Stall speed 75 kt.');
  });

  test('a line of one point becomes a line, and a line a point', () => {
    const { all, again } = draw({ ...stall, lines: [['Stall speed', [[30, 50]]]] });
    expect(all('.xy-lines > *').map((node) => node.localName)).toEqual(['circle']);
    again(stall);
    expect(all('.xy-lines > *').map((node) => node.localName)).toEqual(['polyline']);
    again({ ...stall, lines: [['Stall speed', [[30, 50]]]] });
    expect(all('.xy-lines > *').map((node) => node.localName)).toEqual(['circle']);
  });

  test('the latest handlers are the ones that hear', () => {
    const { el, q, mark } = draw(stall);
    const later = vi.fn();
    drawPlot(el, stall, { mark: later });
    const input = q<HTMLInputElement>('input');
    input.value = '3';
    fire(input, 'input');
    expect(later).toHaveBeenCalledExactlyOnceWith(3);
    expect(mark).not.toHaveBeenCalled();
    // And none at all is fine.
    drawPlot(el, stall);
    input.value = '4';
    fire(input, 'input');
    expect(later).toHaveBeenCalledTimes(1);
  });

  test('an element the host emptied is built again', () => {
    const { el, q, again } = draw(stall);
    const first = q('svg');
    el.replaceChildren();
    again(stall);
    expect(q('svg')).not.toBe(first);
    expect(el.children).toHaveLength(7);
  });

  test('two plots do not share anything', () => {
    const a = draw(stall);
    const b = draw(loading);
    fire(b.q('.xy-handle'), 'keydown', { key: 'ArrowUp' });
    expect(b.drag).toHaveBeenCalledTimes(1);
    expect(a.drag).not.toHaveBeenCalled();
    expect(a.q('.xy-title').textContent).toBe(stall.label);
  });
});

describe('a plot that is off', () => {
  test.each([
    ['the host says so', { disabled: true }, {}],
    ['the answer says so', {}, { disabled: true }],
  ])('when %s, nothing moves', (_, options, fields) => {
    const item: PlotItem = { ...stall, handle: [30, 55], drag: true, grid: [0, 60, 60, 40, 70, 30], ...fields };
    const { q, mark, drag, at } = draw(item, options);
    const input = q<HTMLInputElement>('input');
    expect(input.disabled).toBe(true);
    expect(input.hidden).toBe(false);
    expect(q('svg').hasAttribute('data-scrub')).toBe(false);
    expect(q('.xy-knob').getAttribute('display')).toBe('none');
    const handle = q('.xy-handle');
    expect(handle.hasAttribute('tabindex')).toBe(false);
    expect(handle.hasAttribute('data-move')).toBe(false);
    expect(handle.getAttribute('aria-disabled')).toBe('true');
    expect(handle.getAttribute('role')).toBe('slider');
    fire(q('svg'), 'pointerdown', { ...pointer, ...at(0.2, 0.5) });
    fire(q('svg'), 'pointermove', { ...pointer, ...at(0.4, 0.5) });
    fire(q('.xy-grip'), 'pointerdown', pointer);
    fire(handle, 'keydown', { key: 'ArrowRight' });
    input.value = '7';
    fire(input, 'input');
    expect(mark).not.toHaveBeenCalled();
    expect(drag).not.toHaveBeenCalled();
    // The picture and its words are all there.
    expect(q('.xy-flag text').textContent).toBe('45°');
    expect(q('.xy-said').textContent).toBe(describePlot(item));
  });

  test('it is on again with the next frame', () => {
    const { q, mark, again } = draw(stall, { disabled: true });
    again(stall, false);
    const input = q<HTMLInputElement>('input');
    expect(input.disabled).toBe(false);
    input.value = '7';
    fire(input, 'input');
    expect(mark).toHaveBeenCalledExactlyOnceWith(7);
  });
});

describe('the width of the column', () => {
  const wide = (width: number) =>
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  afterEach(() => vi.restoreAllMocks());

  test.each([
    [320, '0 0 320 240'],
    [440, '0 0 440 330'],
    [600, '0 0 600 380'],
    [200, '0 0 260 220'],
    [0, '0 0 360 270'],
  ])('at %d px the picture is %s, so its words keep their size', (width, box) => {
    wide(width);
    expect(draw(stall).q('svg').getAttribute('viewBox')).toBe(box);
  });

  test('it is drawn again when the column changes, in the same elements', () => {
    const watched: Element[] = [];
    let changed: () => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          changed = callback;
        }
        observe(el: Element) {
          watched.push(el);
        }
      }
    );
    const width = wide(440);
    const { el, q, again } = draw(stall);
    const svg = q('svg');
    expect(watched).toEqual([q('.xy-pic')]);
    width.mockReturnValue(320);
    changed();
    expect(q('svg')).toBe(svg);
    expect(svg.getAttribute('viewBox')).toBe('0 0 320 240');
    // Hidden, it has no width: the picture stays as it was.
    width.mockReturnValue(0);
    changed();
    expect(svg.getAttribute('viewBox')).toBe('0 0 320 240');
    // Off the page it has no width either, and on it again it has.
    el.remove();
    changed();
    expect(svg.getAttribute('viewBox')).toBe('0 0 320 240');
    document.body.append(el);
    width.mockReturnValue(400);
    changed();
    expect(svg.getAttribute('viewBox')).toBe('0 0 400 300');
    // A frame of the answer takes the width there is as well.
    width.mockReturnValue(300);
    again(stall);
    expect(svg.getAttribute('viewBox')).toBe('0 0 300 225');
    expect(watched).toHaveLength(1);
  });

  test('a plot drawn before it is on the page takes its width once it is there', () => {
    let changed: () => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          changed = callback;
        }
        observe() {
          return undefined;
        }
      }
    );
    const width = wide(0);
    const el = document.createElement('figure');
    drawPlot(el, stall);
    const svg = must(el.querySelector('svg'));
    expect(svg.getAttribute('viewBox')).toBe('0 0 360 270');
    // The browser reports it before it has a place, too.
    changed();
    document.body.append(el);
    width.mockReturnValue(320);
    changed();
    expect(svg.getAttribute('viewBox')).toBe('0 0 320 240');
    expect(el.querySelector('svg')).toBe(svg);
  });

  test('names fit at the width of a phone, or go to the key', () => {
    wide(320);
    const { all, q } = draw({
      label: 'Heap',
      lines: [
        ['Heap used', [[0, 120], [60, 480]]],
        ['After each collection', [[0, 120], [60, 210]]],
      ],
      xMin: 0,
      xMax: 60,
      yMin: 0,
      yMax: 600,
    });
    expect(all(".xy-name[data-kind='line']")).toHaveLength(0);
    expect(all('.xy-key span')).toHaveLength(2);
    expect(Number(q('.xy-field').getAttribute('width'))).toBeGreaterThan(250);
    expect(q('.xy-field').getAttribute('viewBox')).toMatch(/^-2 -2 \d+ \d+$/);
  });
});

describe('the numbers along an axis', () => {
  test.each([
    [0, 60, [0, 20, 40, 60]],
    [40, 70, [40, 50, 60, 70]],
    [0, 100, [0, 20, 40, 60, 80, 100]],
    [0, 4000, [0, 1000, 2000, 3000, 4000]],
    [1000, 2000, [1000, 1200, 1400, 1600, 1800, 2000]],
    [-60, 20, [-60, -40, -20, 0, 20]],
    [-2, 4, [-2, 0, 2, 4]],
    [0, 1, [0, 0.2, 0.4, 0.6, 0.8, 1]],
    [0, 0.05, [0, 0.01, 0.02, 0.03, 0.04, 0.05]],
    [35, 47.5, [35, 37.5, 40, 42.5, 45, 47.5]],
    // Limits an answer chose need not be round: the numbers between them are.
    [34, 48, [35, 37.5, 40, 42.5, 45, 47.5]],
    [1400, 2700, [1500, 1750, 2000, 2250, 2500]],
    [0.3, 9.7, [2, 4, 6, 8]],
    [-7, 7, [-5, -2.5, 0, 2.5, 5]],
  ])('from %d to %d are %j', (low, high, values) => {
    expect(plotTicks(low, high).values).toEqual(values);
  });

  test('there are three to six of them, all round and inside the axis', () => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 500; i++) {
      const size = 10 ** Math.floor(random() * 10 - 4);
      const low = (random() * 20 - 10) * size;
      const high = low + (0.05 + random()) * 20 * size;
      const { values, step } = plotTicks(low, high);
      expect(values.length, `${low} to ${high}`).toBeGreaterThanOrEqual(2);
      expect(values.length, `${low} to ${high}`).toBeLessThanOrEqual(6);
      for (const value of values) {
        expect(value).toBeGreaterThanOrEqual(low - 1e-9 * size);
        expect(value).toBeLessThanOrEqual(high + 1e-9 * size);
        expect(Math.abs(value / step - Math.round(value / step))).toBeLessThan(1e-6);
      }
      expect([1, 2, 2.5, 5]).toContain(Number((step / 10 ** Math.floor(Math.log10(step) + 1e-9)).toPrecision(3)));
    }
  });

  test.each([
    [1, 10, [1, 2, 5, 10]],
    [10, 100, [10, 20, 50, 100]],
    [1, 100, [1, 3, 10, 30, 100]],
    [1, 1000, [1, 10, 100, 1000]],
    [10, 1e6, [10, 100, 1000, 1e4, 1e5, 1e6]],
    [0.01, 1, [0.01, 0.03, 0.1, 0.3, 1]],
    [1, 1e9, [1, 100, 1e4, 1e6, 1e8]],
    [1, 1e12, [1, 1000, 1e6, 1e9, 1e12]],
    [2, 2000, [10, 100, 1000]],
    // Much less than a power of ten: the numbers of a linear axis.
    [3, 8, [3, 4, 5, 6, 7, 8]],
    [4, 6, [4, 4.5, 5, 5.5, 6]],
  ])('on a log axis from %d to %d they are %j', (low, high, values) => {
    expect(plotTicks(low, high, true).values).toEqual(values);
  });

  test('an axis with no length, or a log axis from zero, has one number and does not hang', () => {
    expect(plotTicks(5, 5).values).toEqual([5]);
    expect(plotTicks(9, 2).values).toEqual([9]);
    expect(plotTicks(0, 100, true).values).toEqual([0]);
    expect(plotTicks(6, 6.001, true).values).toEqual([6, 6.0002, 6.0004, 6.0006, 6.0008, 6.001]);
  });

  test.each([
    [[0, 20, 40, 60], 20, ['0', '20', '40', '60']],
    [[1000, 1200, 1400, 2000], 200, ['1,000', '1,200', '1,400', '2,000']],
    [[0, 2500, 5000, 7500, 10000], 2500, ['0', '2.5k', '5k', '7.5k', '10k']],
    [[0, 500000, 1e6, 1.5e6, 2e6], 500000, ['0', '500k', '1M', '1.5M', '2M']],
    [[0, 2e9, 4e9], 2e9, ['0', '2B', '4B']],
    [[-60, -40, -20, 0, 20], 20, ['-60', '-40', '-20', '0', '20']],
    [[35, 37.5, 40], 2.5, ['35.0', '37.5', '40.0']],
    [[0, 0.25, 0.5, 0.75, 1], 0.25, ['0', '0.25', '0.50', '0.75', '1.00']],
    [[0, 0.002, 0.004], 0.002, ['0', '0.002', '0.004']],
    // Too close for short words: they would all read the same.
    [[10000, 10002, 10004], 2, ['10,000', '10,002', '10,004']],
    // A log axis.
    [[1, 10, 100, 1000, 1e4, 1e6], 0, ['1', '10', '100', '1k', '10k', '1M']],
    [[0.01, 0.03, 0.1], 0, ['0.01', '0.03', '0.1']],
  ])('%j are written %j', (values, step, texts) => {
    expect(plotTickTexts(values, step)).toEqual(texts);
  });
});

describe('the steps a reader takes', () => {
  test('have round amounts, and the ends are exact', () => {
    expect(plotPlace(0, 60, 120, 0)).toBe(0);
    expect(plotPlace(0, 60, 120, 1)).toBe(0.5);
    expect(plotPlace(0, 60, 120, 90)).toBe(45);
    expect(plotPlace(0, 60, 120, 120)).toBe(60);
    expect(plotPlace(0, 0.9, 3, 1)).toBe(0.3);
    expect(plotPlace(34, 48, 140, 72)).toBe(41.2);
    expect(plotPlace(0.1, 0.7, 6, 2)).toBe(0.3);
  });

  test('stay between the ends, whatever is asked for', () => {
    expect(plotPlace(0, 60, 120, -5)).toBe(0);
    expect(plotPlace(0, 60, 120, 500)).toBe(60);
    expect(plotPlace(0, 60, 120, NaN)).toBe(0);
    expect(plotPlace(0, 60, 120, 2.4)).toBe(1);
    expect(plotPlace(5, 5, 0, 3)).toBe(5);
  });

  test('on a log axis are equal ratios, to four figures', () => {
    expect(plotPlace(1, 10000, 100, 50, true)).toBe(100);
    expect(plotPlace(1, 10000, 100, 1, true)).toBe(1.096);
    expect(plotPlace(1, 10000, 100, 99, true)).toBe(9120);
    expect(plotPlace(1, 10000, 100, 100, true)).toBe(10000);
  });
});

describe('the plot in words', () => {
  test('names the axes and their ranges, every line, and the marked values', () => {
    expect(describePlot(stall)).toBe(
      'Stall speed against bank angle. ' +
        'Bank angle from 0° to 60°. Stall speed from 40 kt to 70 kt. ' +
        'Line Stall speed: starts at 48 kt at 0°, ends at 67.9 kt at 60°, lowest 48 kt at 0°, highest 67.9 kt at 60°. ' +
        'Line across Approach: Stall speed 65 kt. ' +
        'Marked: Bank angle 45°: Stall speed 57.1 kt.'
    );
  });

  test('names every region, point, line across and the handle', () => {
    expect(describePlot(loading)).toBe(
      'Loading against the envelope. ' +
        'CG from 34 in aft of datum to 48 in aft of datum. Weight from 1,400 lb to 2,700 lb. ' +
        'Area Normal: CG 35 in aft of datum to 47.3 in aft of datum, Weight 1,500 lb to 2,550 lb. ' +
        'Area Utility: CG 35 in aft of datum to 40.5 in aft of datum, Weight 1,500 lb to 2,200 lb. ' +
        'Point Landing: CG 40.5 in aft of datum, Weight 2,140 lb, inside Normal. ' +
        'Line across Max gross: Weight 2,550 lb. ' +
        'A handle to move: CG 41.2 in aft of datum, Weight 2,300 lb, inside Normal.'
    );
  });

  test('says what has no name, a log scale, one point, and a line that is not there', () => {
    expect(
      describePlot({
        label: 'Growth',
        lines: [
          ['', [[10, 20], [500, 9000], [1000, 4000]]],
          ['', [[400, 77]]],
        ],
        areas: [['', [[10, 1], [20, 5], [10, 5]]]],
        dots: [['', 15, 4]],
        rules: [['', 'x', 100]],
        handle: [600, 50],
        mark: 20,
        logY: true,
        xMin: 0,
        xMax: 1000,
        yMin: 1,
        yMax: 10000,
      })
    ).toBe(
      'Growth. Across from 0 to 1,000. Up from 1 to 10,000, on a log scale. ' +
        'Line number 1: starts at 20 at 10, ends at 4,000 at 1,000, lowest 20 at 10, highest 9,000 at 500. ' +
        'Line number 2: one point, 77 at 400. ' +
        'Area number 1: 10 to 20, 1 to 5. ' +
        'Point number 1: 15, 4, inside area 1. ' +
        'Line across number 1: 100. ' +
        'A handle: 600, 50, outside the area. ' +
        'Marked: 20: Line 1 22.7, Line 2 no value.'
    );
  });

  test('a letter in brackets is the symbol of the quantity, not a unit', () => {
    const text = describePlot({
      label: 'Work',
      xTitle: 'Items (n)',
      yTitle: 'Time (s)',
      dots: [['Now', 500, 2.5]],
      xMin: 0,
      xMax: 1000,
      yMin: 0,
      yMax: 5,
    });
    expect(text).toBe('Work. Items (n) from 0 to 1,000. Time from 0 s to 5 s. Point Now: Items (n) 500, Time 2.5 s.');
  });

  test('writes amounts as the answer gave them, long ones short', () => {
    const text = describePlot({
      label: 'ISA',
      xTitle: 'Altitude (ft)',
      yTitle: 'Temperature (°C)',
      lines: [['ISA', [[0, 15], [36089, -56.5], [2500000, -56.5]]]],
      xMin: 0,
      xMax: 3000000,
      yMin: -60,
      yMax: 20,
    });
    expect(text).toContain('Altitude from 0 ft to 3M ft.');
    expect(text).toContain('starts at 15°C at 0 ft, ends at -56.5°C at 2.5M ft, lowest -56.5°C at 36,089 ft');
  });
});

describe('the name of a dot', () => {
  const [low, high] = [0, 20];
  const drain = (n: number) => 700 / (n + 10);
  const fill = (n: number) => 20 + n / 2;
  const steps = Array.from({ length: 21 }, (_, n) => n);
  const tank = (at: number): PlotItem => ({
    label: 'Two pumps',
    lines: [['Out', steps.map((n) => [n, drain(n)])], ['In', steps.map((n) => [n, fill(n)])]],
    dots: [['Out here', at, drain(at)], ['In here', at, fill(at)]],
    mark: at,
    scrub: true,
    slide: [low, high, 200],
    xMin: low,
    xMax: high,
    yMin: 0,
    yMax: 80,
  });
  /** Where each name is: its box, about as wide as its letters, and its place from its point. */
  const placed = ({ all }: ReturnType<typeof draw>) =>
    all(".xy-name[data-kind='dot']").map((el, i) => {
      const [x, y] = ['x', 'y'].map((name) => Number(el.getAttribute(name)));
      const wide = (el.textContent ?? '').length * 6.7;
      const anchor = el.getAttribute('text-anchor');
      const left = anchor === 'end' ? x - wide : anchor === 'middle' ? x - wide / 2 : x;
      const dot = all('.xy-dots circle')[i];
      const [cx, cy] = ['cx', 'cy'].map((name) => Number(dot.getAttribute(name)));
      return { box: [left, y - 9, left + wide, y + 2], side: `${Math.round(x - cx)}, ${Math.round(y - cy)}` };
    });

  test('is off the line of the mark, off the lines of the plot, and off the other names', () => {
    for (const at of [4, 8, 12, 16]) {
      const page = draw(tank(at));
      const pole = Number(page.q('.xy-pole').getAttribute('x1'));
      const names = placed(page);
      expect(names).toHaveLength(2);
      for (const { box } of names) expect(box[0] < pole && pole < box[2], `${box} on ${pole}`).toBe(false);
      const [a, b] = names.map(({ box }) => box);
      expect(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]).toBe(false);
      // The lines are drawn from the corner of the plot: each goes through its own dot.
      const corners = page.all('.xy-lines polyline').flatMap((line, i) => {
        const points = (line.getAttribute('points') ?? '').trim().split(/\s+/).map((pair) => pair.split(',').map(Number));
        const dot = page.all('.xy-dots circle')[i];
        const [dx, dy] = ['cx', 'cy'].map((name, axis) => Number(dot.getAttribute(name)) - points[at][axis]);
        return points.map(([x, y]) => [x + dx, y + dy]);
      });
      expect(corners).toHaveLength(42);
      for (const { box } of names)
        for (const [x, y] of corners) expect(x > box[0] && x < box[2] && y > box[1] && y < box[3], `${x}, ${y} in ${box}`).toBe(false);
      page.el.remove();
    }
  });

  test('stays on its side while the mark is moved, and does not go to and fro', () => {
    const page = draw(tank(3));
    const sides: string[][] = [];
    for (let at = 3; at <= 17; at += 0.1) {
      page.again(tank(at));
      sides.push(placed(page).map(({ side }) => side));
    }
    expect(sides.length).toBeGreaterThan(130);
    for (const i of [0, 1]) {
      const moves = sides.filter((now, n) => n && now[i] !== sides[n - 1][i]).length;
      expect(moves, `name ${i}`).toBeLessThanOrEqual(4);
    }
    // A step and back at any place: once it has moved, it stays there.
    for (let at = 3; at <= 17; at += 0.5) {
      const there = [at, at + 0.1, at, at + 0.1, at].map((next) => {
        page.again(tank(next));
        return JSON.stringify(placed(page).map(({ side }) => side));
      });
      expect(new Set(there.slice(1)).size, String(at)).toBe(1);
    }
  });
});
