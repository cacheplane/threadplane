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

  test('twelve lines have distinct combinations of palette and dash in the key and at the mark', () => {
    const lines = Array.from({ length: 12 }, (_, i) => ['Series ' + i, [[0, i], [1, i + 1]]] as const);
    const base = { label: 'Series', lines, xMin: 0, xMax: 1, yMin: 0, yMax: 12 };
    const { all, again } = draw(base);
    const styles = (selector: string) => all(selector).map((el) => {
      const series = el.getAttribute('data-series');
      const dash = el.getAttribute('data-dash');
      expect(series).toMatch(/^[0-5]$/);
      if (dash) expect(dash).toMatch(/^[1-5]$/);
      return series + '/' + dash;
    });
    const drawn = styles('.xy-lines polyline');
    expect(new Set(drawn).size).toBe(12);
    expect(styles('.xy-key span')).toEqual(drawn);
    again({ ...base, mark: 0.5 });
    expect(styles('.xy-read > span:not(.xy-where)')).toEqual(drawn);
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

  test('it reaches both ends where they are no whole number of steps', () => {
    const uneven: PlotItem = { ...stall, xMin: 0, xMax: 60, slide: [3.25, 57.2, 6, 10], mark: 57.2 };
    const { q, mark, at, again, texts } = draw(uneven);
    const input = q<HTMLInputElement>('input');
    expect([input.max, input.value]).toEqual(['6', '6']);
    // The end says itself, and not the round number next to it.
    expect(q('.xy-flag text').textContent).toBe('57.2°');
    for (const [x, n] of [[0, 0], [5 / 60, 0], [8 / 60, 1], [0.5, 3], [53 / 60, 5], [54 / 60, 6], [1, 6]]) {
      fire(q('svg'), 'pointerdown', { ...pointer, ...at(x, 0.5) });
      fire(q('svg'), 'pointerup', pointer);
      // One where the mark is already asks for nothing.
      if (n < 6) expect(mark, String(x)).toHaveBeenLastCalledWith(n);
    }
    // Every place the page may ask for is the step it shows then.
    for (let n = 0; n <= 6; n++) {
      again({ ...uneven, mark: plotPlace(3.25, 57.2, 6, n, false, 10) });
      expect(input.value).toBe(String(n));
      expect(texts('.xy-flag text')).toEqual([['3.25°', '10°', '20°', '30°', '40°', '50°', '57.2°'][n]]);
    }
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
    again({ ...loading, handle: [35, 1700] });
    expect(q('.xy-handle').getAttribute('aria-valuetext')).toBe('CG 35 in aft of datum, Weight 1,700 lb, on the boundary of Normal and Utility');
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
    // Ends a rounding error apart have no round number between them, and one label for both.
    expect(plotTicks(0.3, 0.1 + 0.2)).toEqual({ values: [0.3], step: 0 });
    expect(plotTicks(1e6, 1e6 + 1e-9)).toEqual({ values: [1e6], step: 0 });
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

  test('are whole numbers of a step that does not fit the ends, and the ends', () => {
    expect([0, 1, 2, 3, 4].map((n) => plotPlace(-7, 7, 4, n, false, 5))).toEqual([-7, -5, 0, 5, 7]);
    expect([0, 1, 2, 3, 9].map((n) => plotPlace(0, 1, 4, n, false, 0.3))).toEqual([0, 0.3, 0.6, 0.9, 1]);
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
        'Point Landing: CG 40.5 in aft of datum, Weight 2,140 lb, inside Normal, on the boundary of Utility. ' +
        'Line across Max gross: Weight 2,550 lb. ' +
        'A handle to move: CG 41.2 in aft of datum, Weight 2,300 lb, inside Normal.'
    );
  });

  test('distinguishes corners and edges from points just inside or outside a shaded region', () => {
    const text = describePlot({
      label: 'Signed area',
      areas: [['Below zero', [[3, 0], [4, 0], [4, -2]]]],
      dots: [
        ['End', 4, -2],
        ['Top', 3.5, 0],
        ['Right', 4, -1],
        ['Slope', 3.5, -1],
        ['Above', 3.5, -0.99],
        ['Below', 3.5, -1.01],
        ['Past', 4.5, -3],
      ],
      xMin: 0,
      xMax: 5,
      yMin: -3,
      yMax: 6,
    });
    expect(text).toContain('Point End: 4, -2, on the boundary of Below zero.');
    expect(text).toContain('Point Top: 3.5, 0, on the boundary of Below zero.');
    expect(text).toContain('Point Right: 4, -1, on the boundary of Below zero.');
    expect(text).toContain('Point Slope: 3.5, -1, on the boundary of Below zero.');
    expect(text).toContain('Point Above: 3.5, -0.99, inside Below zero.');
    expect(text).toContain('Point Below: 3.5, -1.01, outside Below zero.');
    expect(text).toContain('Point Past: 4.5, -3, outside Below zero.');
  });

  test('tests the drawn edge on a log axis and limits a collapsed edge to its point', () => {
    const text = describePlot({
      label: 'Growth',
      areas: [
        ['', [[1, 0], [1, 10], [100, 10]]],
        ['Collapsed', [[10, 1], [10, 1], [10, 1]]],
      ],
      dots: [['Halfway', 10, 5], ['Single', 10, 1], ['Other', 10, 2]],
      xMin: 1,
      xMax: 100,
      logX: true,
      yMin: 0,
      yMax: 10,
    });
    expect(text).toContain('Point Halfway: 10, 5, on the boundary of area 1.');
    expect(text).toContain('Point Single: 10, 1, on the boundary of Collapsed.');
    expect(text).toContain('Point Other: 10, 2, outside every area.');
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

/** Every name of a plot, as the box of its letters, and what is drawn that no name may lie on. */
function names({ q, all, frame }: ReturnType<typeof draw>) {
  const number = (el: Element, name: string) => Number(el.getAttribute(name));
  const { left, top, across, down } = frame();
  const boxes = all('.xy-name').map((el) => {
    const [x, y] = [number(el, 'x'), number(el, 'y')];
    const wide = must(el.textContent).length * 6.7;
    const anchor = el.getAttribute('text-anchor');
    const from = anchor === 'start' ? x : anchor === 'end' ? x - wide : x - wide / 2;
    return { text: must(el.textContent), kind: el.getAttribute('data-kind'), box: [from, y - 9, from + wide, y + 2] };
  });
  const lines = all('.xy-lines polyline').flatMap((el) => {
    const points = must(el.getAttribute('points')).split(' ').map((pair) => pair.split(',').map(Number));
    return points.slice(1).map((to, i) => [left + points[i][0], top + points[i][1], left + to[0], top + to[1]]);
  });
  const rules = all('.xy-rules line').map((el) => ['x1', 'y1', 'x2', 'y2'].map((name) => number(el, name)));
  const axis = [left, top + down, left + across, top + down];
  const pole = q('.xy-mark').hasAttribute('display') ? [] : [['x1', 'y1', 'x2', 'y2'].map((name) => number(q('.xy-pole'), name))];
  // Every pixel of a stretch, looked for in the box.
  const on = ([a, b, c, d]: number[], [x1, y1, x2, y2]: number[]) => {
    const count = Math.ceil(Math.hypot(x2 - x1, y2 - y1)) || 1;
    for (let i = 0; i <= count; i++) {
      const [x, y] = [x1 + ((x2 - x1) * i) / count, y1 + ((y2 - y1) * i) / count];
      if (x > a && x < c && y > b && y < d) return true;
    }
    return false;
  };
  const struck = boxes.flatMap(({ text, box }) =>
    ([['a line', lines], ['a rule', rules], ['the axis', [axis]], ['the mark', pole]] as const).flatMap(([what, list]) =>
      list.some((stretch) => on(box, stretch)) ? [`${text} on ${what}`] : []
    )
  );
  const lying = boxes.flatMap(({ text, box: a }, i) =>
    boxes.slice(i + 1).flatMap(({ text: other, box: b }) =>
      a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1] ? [`${text} on ${other}`] : []
    )
  );
  const of = (text: string) => must(boxes.find((name) => name.text.startsWith(text))).box;
  return { boxes, of, wrong: [...struck, ...lying] };
}
const growth = (span: number): [number, number][] =>
  Array.from({ length: 33 }, (_, i) => [(span * i) / 32, 3 * 2 ** ((span * i) / 32)]);
const machine: PlotItem = {
  label: 'Peak inserts',
  lines: [['Your peak', growth(Math.log2(12)), 'signal']],
  rules: [['r6g.16xlarge', 'y', 12, 'warn'], ['r8g.48xlarge', 'y', 36, 'bad']],
  dots: [['Now', 0, 3, 'signal'], ['Shard', Math.log2(12), 36, 'bad']],
  xMin: 0,
  xMax: 8,
  yMin: 0,
  yMax: 40,
};
const crosswind = (mark?: number): PlotItem => {
  const curve = Array.from({ length: 31 }, (_, i): [number, number] => [30 + i * 2, 12 / Math.sin(((30 + i * 2) * Math.PI) / 180)]);
  return {
    label: 'Wind across the runway',
    yTitle: 'Wind (kt)',
    lines: [['Most', curve, 'signal']],
    areas: [['Inside your limit', [[30, 0], ...curve, [90, 0]], 'good']],
    ...(mark === undefined ? {} : { mark, scrub: true, slide: [30, 90, 60] }),
    xMin: 30,
    xMax: 90,
    yMin: 0,
    yMax: 40,
  };
};
const margin = (mark: number, more: Partial<PlotItem> = {}): PlotItem => ({
  label: 'Over the stall',
  xTitle: 'Bank (°)',
  yTitle: 'Speed (kt)',
  lines: [
    ['You', [[0, 67.5], [64, 67.5]], 'ink'],
    ['Stall', Array.from({ length: 33 }, (_, i): [number, number] => [i * 2, 48 / Math.sqrt(Math.cos((i * 2 * Math.PI) / 180))]), 'bad'],
  ],
  gap: [1, 0, 'Margin'],
  mark,
  scrub: true,
  slide: [0, 64, 64],
  xMin: 0,
  xMax: 64,
  yMin: 40,
  yMax: 80,
  ...more,
});

describe('where names go', () => {
  test('the name of a line that ends on a rule is above or below the rule', () => {
    expect(names(draw(machine)).wrong).toEqual([]);
  });

  test.each([40, 43, 45, 50])('the name of a dot at the start of a curve leaves the curve in sight, up to %d', (yMax) => {
    for (const span of [Math.log2(12), 3, 7.9])
      expect(names(draw({ ...machine, lines: [['Your peak', growth(span).map(([x, y]) => [x / 2, y])]], dots: [['Now', 0, 3]], yMax })).wrong).toEqual([]);
  });

  test('a name that ends on zero is above the axis, clear of the end of another line', () => {
    const page = draw({
      label: 'Work left',
      lines: [
        ['5 of you', [[0, 70], [14, 0]], 'muted'],
        ['With 3 more', [[0, 70], [4, 50], [10.25, 0]], 'signal'],
      ],
      rules: [['Deadline', 'x', 9, 'warn']],
      xMin: 0,
      xMax: 15,
      yMin: 0,
      yMax: 75,
    });
    const { wrong, of } = names(page);
    expect(wrong).toEqual([]);
    const { top, down } = page.frame();
    for (const name of ['5 of you', 'With 3 more']) expect(of(name)[3]).toBeLessThan(top + down);
  });

  test('names clear zero where it is inside the plot', () => {
    const { wrong } = names(
      draw({
        label: 'Profit',
        lines: [['Plan', [[0, -20], [5, 0]]], ['Actual', [[0, -10], [3, 30], [5, 0.4]]]],
        xMin: 0,
        xMax: 6,
        yMin: -20,
        yMax: 40,
      })
    );
    expect(wrong).toEqual([]);
    const page = draw({ label: 'P', lines: [['Plan', [[0, -20], [4, 0]]]], xMin: 0, xMax: 6, yMin: -20, yMax: 20 });
    const zero = Number(page.q('.xy-zero').getAttribute('y1'));
    const [, high, , low] = names(page).of('Plan');
    expect(high < zero && zero < low).toBe(false);
  });

  test('a line that leaves the plot has its name where it leaves', () => {
    const page = draw({
      label: 'Load',
      lines: [['Factor', Array.from({ length: 89 }, (_, i): [number, number] => [i, 1 / Math.cos((i * Math.PI) / 180)])], ['One', [[0, 1], [90, 1]]]],
      xMin: 0,
      xMax: 90,
      yMin: 0,
      yMax: 4,
    });
    const { left, across } = page.frame();
    // 1 / cos is 4 at 75.5 degrees.
    expect(names(page).of('Factor')[0]).toBeCloseTo(left + (75.5 / 90) * across + 7, -1);
  });

  test('a line that goes far out of the plot is the same on it, and is cut off outside', () => {
    const curve = (fn: (x: number) => number): PlotItem => ({
      label: 'Growth',
      lines: [['Growth', Array.from({ length: 301 }, (_, i): [number, number] => [i / 10, fn(i / 10)])]],
      areas: [['Under', Array.from({ length: 301 }, (_, i): [number, number] => [i / 10, fn(i / 10)])]],
      xMin: 0,
      xMax: 30,
      yMin: 0,
      yMax: 100,
    });
    const page = draw(curve(Math.exp));
    const { left, top, across, down } = page.frame();
    for (const selector of ['.xy-lines polyline', '.xy-areas polygon']) {
      const points = must(page.q(selector).getAttribute('points')).split(' ').map((at) => at.split(',').map(Number));
      // A browser counts in seven digits: e to the 30 is 1e11 plots high.
      for (const [x, y] of points) {
        expect(Math.abs(x)).toBeLessThanOrEqual(10 * across);
        expect(Math.abs(y)).toBeLessThanOrEqual(10 * down);
      }
      // On the plot every point is where it was: 4.6 is the last below 100.
      for (let i = 0; i <= 46; i++) {
        expect(points[i][0]).toBeCloseTo((i / 300) * across, 1);
        expect(points[i][1]).toBeCloseTo(down * (1 - Math.exp(i / 10) / 100), 1);
      }
    }
    // Its name is where it leaves, at 4.6 of 30.
    expect(names(page).of('Growth')[0]).toBeCloseTo(left + (4.6 / 30) * across + 7, -1);
    expect(names(page).of('Growth')[1]).toBeLessThan(top + down / 4);
    // A line that leaves by less than that has the points it was given.
    page.again(curve((x) => x * 20));
    expect(must(page.q('.xy-lines polyline').getAttribute('points')).split(' ')).toHaveLength(301);
  });

  test('what comes after a point far out of the plot is where it says, to the last digit', () => {
    // The tangent of 90 degrees is 1.6e16, and an amount of a few has no digits left in a sum with it.
    for (const far of [Math.tan(Math.PI / 2), 1e20, -1e60, 1e100]) {
      const page = draw({
        label: 'Slopes',
        lines: [
          ['tan x', [[0, 0], [90, far], [135, -1]]],
          ['flat', [[0, 1], [135, 1]]],
        ],
        xMin: 0,
        xMax: 135,
        yMin: -5,
        yMax: 5,
        mark: 135,
        gap: [1, 0, ''],
      });
      const { left, top, across, down } = page.frame();
      const points = must(page.q('.xy-lines polyline').getAttribute('points')).split(' ').map((at) => at.split(',').map(Number));
      // It comes back straight down at the last point, and not from the place of the point before it.
      const [before, last] = points.slice(-2);
      expect(before[0], String(far)).toBeCloseTo(across, 0);
      expect(before[1]).toBeCloseTo(far > 0 ? -9 * down : 10 * down, 0);
      expect(last[1]).toBeCloseTo(0.6 * down, 0);
      // So are its point at the mark, its name and what the bracket says.
      expect(Number(must(page.q('.xy-at circle').getAttribute('cy')))).toBeCloseTo(top + 0.6 * down, 0);
      expect(Math.abs(names(page).of('tan x')[1] - (top + 0.6 * down + 4))).toBeLessThan(25);
      expect(names(page).of('tan x')[0]).toBeGreaterThan(left + across);
      expect(page.q('.xy-names text[data-kind="gap"]').textContent).toBe('-2');
    }
  });

  test('a line from far out on both sides keeps its slope on the plot', () => {
    const page = draw({ label: 'Slope', lines: [['', [[-1e90, -2e90], [0.5, 0.5]]]], xMin: 0, xMax: 1, yMin: 0, yMax: 1 });
    const { across, down } = page.frame();
    const points = must(page.q('.xy-lines polyline').getAttribute('points')).split(' ').map((at) => at.split(',').map(Number));
    const [[ax, ay], [bx, by]] = points.slice(-2);
    expect((by - ay) / down / ((bx - ax) / across)).toBeCloseTo(-2, 1);
  });

  test('six lines that end close together have their names in the order of the ends', () => {
    const { boxes, wrong } = names(
      draw({
        label: 'Six',
        lines: Array.from({ length: 6 }, (_, i) => ['L' + i, [[0, i], [10, 5 + i / 3]]] as const),
        rules: [['Cap', 'y', 6]],
        xMin: 0,
        xMax: 10,
        yMin: 0,
        yMax: 8,
      })
    );
    expect(wrong).toEqual([]);
    const tops = boxes.filter(({ kind }) => kind === 'line').map(({ box }) => box[1]);
    expect(tops).toEqual([...tops].sort((a, b) => b - a));
  });

  test('the name of a dot is on the side of a limit that its dot is on', () => {
    const allowed: PlotItem['areas'] = [['Allowed', [[2.4, 780], [2.4, 980], [2.46, 1150], [2.59, 1150], [2.59, 780]], 'good']];
    const base = { label: 'Limits', areas: allowed, xMin: 2.36, xMax: 2.64, yMin: 750, yMax: 1250 };
    for (let mass = 1100; mass < 1149; mass += 3) {
      const page = draw({ ...base, rules: [['Max landing, original struts', 'y', 1092, 'warn']], dots: [['Over', 2.494, 1185, 'bad'], ['As litres', 2.489, mass, 'signal']] });
      const { top, down } = page.frame();
      const Y = (value: number) => top + ((1250 - value) / 500) * down;
      const [, high, , low] = names(page).of('As litres');
      expect((high + low) / 2, String(mass)).toBeGreaterThan(Y(1150));
      expect((high + low) / 2, String(mass)).toBeLessThan(Y(1092));
      page.el.remove();
    }
    // A rule is a limit too, across and up.
    for (const [rule, x, y] of [[['Vne', 'x', 50], 48, 20], [['Vne', 'x', 50], 52, 20], [['Max', 'y', 50], 20, 47], [['Max', 'y', 50], 20, 53]] as const) {
      const page = draw({ label: 'R', rules: [rule], dots: [['You are here', x, y]], xMin: 0, xMax: 100, yMin: 0, yMax: 100 });
      const line = page.q('.xy-rules line');
      const [a, b, c, d] = names(page).of('You are here');
      const [at, is] = rule[1] === 'x' ? [Number(line.getAttribute('x1')), (a + c) / 2] : [Number(line.getAttribute('y1')), (b + d) / 2];
      const before = rule[1] === 'x' ? x < 50 : y > 50;
      expect(is < at, `${x}, ${y}`).toBe(before);
    }
  });

  test('the name of a region is on the wider side of the mark', () => {
    for (const mark of [45, 50, 55, 65, 70, 75]) {
      const page = draw(crosswind(mark));
      const { wrong, of } = names(page);
      expect(wrong, String(mark)).toEqual([]);
      const pole = Number(page.q('.xy-pole').getAttribute('x1'));
      expect(of('Inside')[0] > pole, String(mark)).toBe(mark < 60);
      page.el.remove();
    }
    expect(names(draw(crosswind())).wrong).toEqual([]);
    // With room on neither side of a mark that stays, the key has it.
    const { texts } = draw({ ...crosswind(60), scrub: undefined, slide: undefined, areas: [['Inside the limit you have set', must(crosswind().areas)[0][1], 'good']] });
    expect(texts('.xy-key span')).toEqual(['Inside the limit you have set']);
  });

  test('beside the plot there is room for a name that needs it, and none for one that does not', () => {
    const end = (x: number, name = 'Your peak') => {
      const { left, across } = draw({ label: 'P', lines: [[name, [[0, 0], [x, 10]]], ['B', [[0, 0], [1, 1]]]], xMin: 0, xMax: 8, yMin: 0, yMax: 40 }).frame();
      return 360 - left - across;
    };
    expect(end(4)).toBeLessThanOrEqual(13);
    expect(end(8)).toBeGreaterThan(9 * 6.7);
    // It grows with the line, and does not leap.
    let was = end(4);
    for (let x = 4; x <= 8; x += 0.1) {
      const now = end(x);
      expect(now).toBeGreaterThanOrEqual(was);
      expect(now - was).toBeLessThan(10);
      was = now;
    }
  });
});

describe('names with too little room', () => {
  const inside = (page: ReturnType<typeof draw>) => {
    const { left } = page.frame();
    for (const { text, box } of names(page).boxes) {
      expect(box[0], text).toBeGreaterThanOrEqual(left - 1);
      expect(box[2], text).toBeLessThanOrEqual(360);
    }
  };
  const axes = { xMin: 0, xMax: 10, yMin: 0, yMax: 10 };

  test('a name with no room on either side of its dot or its rule is moved over, and none runs off the plot', () => {
    const text = 'Never exceed speed in smooth air';
    for (const x of [3, 5, 7]) {
      const page = draw({ label: 'R', dots: [[text, x, 3]], rules: [[text, 'x', x]], ...axes });
      expect(page.texts('.xy-name')).toEqual([text, text]);
      inside(page);
      page.el.remove();
    }
  });

  test('a name longer than the plot is cut at its end, and is whole in words', () => {
    const text = 'A name that goes on for far longer than any plot is wide to hold it';
    const page = draw({ label: 'R', dots: [[text, 3, 7]], rules: [[text, 'x', 5], [text, 'y', 5]], ...axes });
    for (const said of page.texts('.xy-name')) expect(said).toMatch(/^A name that goes on for far .*…$/);
    inside(page);
    expect(must(page.q('.xy-said').textContent).split(text)).toHaveLength(4);
  });

  test('a gap whose name has no room on either side of the mark has its difference alone', () => {
    const page = draw(margin(30, { gap: [1, 0, 'Margin that is left over the stall'] }));
    expect(page.texts(".xy-name[data-kind='gap']")).toEqual(['15.9 kt']);
    inside(page);
    expect(page.q('.xy-said').textContent).toContain('Margin that is left over the stall 15.9 kt from Stall to You.');
    // At an end of the plot there is room.
    page.again(margin(0, { gap: [1, 0, 'Margin that is left over the stall'] }));
    expect(page.texts(".xy-name[data-kind='gap']")).toEqual(['Margin that is left over the stall 19.5 kt']);
    inside(page);
  });

  test('the bracket of a gap does not run through the name of a rule', () => {
    for (let mark = 5; mark < 9; mark += 0.1) {
      const page = draw({
        label: 'R',
        lines: [['Low', [[0, 1], [10, 1]]], ['High', [[0, 9], [10, 9]]]],
        rules: [['Limit for you', 'y', 7]],
        gap: [0, 1, 'Room'],
        mark,
        ...axes,
      });
      const corners = must(page.q('.xy-gap').getAttribute('points')).split(' ').map((pair) => Number(pair.split(',')[0]));
      const [from, , to] = names(page).of('Limit for you');
      expect(Math.max(...corners) < from || Math.min(...corners) > to, String(mark)).toBe(true);
      page.el.remove();
    }
  });
});

describe('names while the mark is moved', () => {
  /** Drag the mark there and back, and see how often each name leaps rather than moves along. */
  const drag = (item: (at: number) => PlotItem, from: number, to: number, step: number) => {
    const page = draw(item(from));
    const places: number[] = [];
    for (let at = from; at <= to; at += step) places.push(at);
    places.push(...[...places].reverse());
    const leaps: Record<string, number> = {};
    const wrong = new Set<string>();
    let was = names(page);
    for (const at of places) {
      page.again(item(at));
      const now = names(page);
      for (const text of now.wrong) wrong.add(text + ' at ' + at);
      for (const { text, box } of now.boxes) {
        const key = text.replace(/ -?[\d.]+.*$/, '');
        const old = was.boxes.find((name) => name.text.startsWith(key));
        leaps[key] ??= 0;
        if (old && Math.hypot((old.box[0] + old.box[2] - box[0] - box[2]) / 2, old.box[1] - box[1]) > 25) leaps[key]++;
      }
      was = now;
    }
    // A step and back, anywhere: once a name has moved it stays there.
    for (const at of places.slice(places.length / 2)) {
      const there = [at, at + step, at, at + step, at].map((next) => {
        page.again(item(Math.min(to, next)));
        return names(page).boxes.map(({ box }) => box.map(Math.round).join());
      });
      expect(there[4], String(at)).toEqual(there[2]);
    }
    page.el.remove();
    return { leaps, wrong: [...wrong] };
  };

  test('the name of a region goes to the other side of the mark once each way, or moves over once before', () => {
    const { leaps, wrong } = drag(crosswind, 30, 90, 1);
    expect(leaps['Inside your limit']).toBeLessThanOrEqual(4);
    expect(leaps['Inside your limit']).toBeGreaterThan(0);
    expect(leaps['Most']).toBe(0);
    expect(wrong).toEqual([]);
  });

  test('the name of a gap changes sides at most once each way', () => {
    const { leaps } = drag((at) => margin(at), 0, 64, 1);
    expect(leaps['You'] + leaps['Stall']).toBe(0);
    const page = draw(margin(0));
    const ways = Array.from({ length: 129 }, (_, i) => {
      page.again(margin(64 - Math.abs(64 - i)));
      return names(page).of('Margin')[0] > Number(page.q('.xy-pole').getAttribute('x1'));
    });
    expect(ways.filter((way, i) => i && way !== ways[i - 1]).length).toBeLessThanOrEqual(2);
  });

  test('a name keeps its place while the number in it changes', () => {
    const item = (mark: number): PlotItem => ({
      label: 'F',
      yTitle: 'Speed (kt)',
      lines: [['Low', [[0, 23], [50, 35], [100, 6]]], ['High', [[0, 46], [50, 23], [100, 11]]]],
      gap: [0, 1, 'Margin'],
      mark,
      scrub: true,
      slide: [0, 100, 100],
      xMin: 0,
      xMax: 100,
      yMin: 0,
      yMax: 50,
    });
    const page = draw(item(42));
    const ways = [43, 42, 43, 42, 43].map((at) => {
      page.again(item(at));
      return page.q(".xy-name[data-kind='gap']").getAttribute('text-anchor');
    });
    expect(new Set(ways).size).toBe(1);
  });

  test('names of lines and rules that the mark passes move out of its way and stay', () => {
    const item = (mark: number): PlotItem => ({
      ...machine,
      dots: undefined,
      lines: [['Your peak', growth(Math.log2(14)), 'signal'], ['Other', [[0, 20], [8, 28]]]],
      mark,
      scrub: true,
      slide: [0, 8, 80],
      yMax: 45,
    });
    const { leaps, wrong } = drag(item, 0, 8, 0.2);
    for (const [name, count] of Object.entries(leaps)) expect(count, name).toBeLessThanOrEqual(4);
    expect(wrong).toEqual([]);
  });
});

describe('the names of dots on a curve', () => {
  const speeds = Array.from({ length: 106 }, (_, i) => 35 + i);
  const need = (parasite: number) => (v: number) => (3 / (v / 58) + parasite * (v / 58) ** 3) / 4;
  const [clean, flaps] = [need(1), need(1.5)];
  /** The power that level flight needs, clean and with flaps, and what it is at the mark. */
  const power = (mark: number, more: Partial<PlotItem> = {}): PlotItem => ({
    label: 'Power curves',
    xTitle: 'Airspeed (kt)',
    lines: [['Clean', speeds.map((v) => [v, clean(v)]), 'muted'], ['Full flaps', speeds.map((v) => [v, flaps(v)]), 'signal']],
    dots: [['Clean at selected speed', mark, clean(mark), 'muted'], ['Full flaps at selected speed', mark, flaps(mark), 'signal']],
    mark,
    scrub: true,
    slide: [35, 140, 105],
    xMin: 0,
    xMax: 150,
    yMin: 0,
    yMax: 6,
    ...more,
  });
  /** One curve with its lowest part on the foot of the plot, and a rule there. */
  const lowest = (mark: number, more: Partial<PlotItem> = {}): PlotItem => {
    const at = (v: number) => (130 / v + (v / 65) ** 2) / 3;
    return power(mark, {
      lines: [['Power required', speeds.map((v) => [v, at(v)]), 'signal']],
      rules: [['Minimum power speed', 'x', 65, 'muted']],
      dots: [['Your selected speed', mark, at(mark), 'signal']],
      yMin: 1,
      yMax: 2,
      ...more,
    });
  };
  const covered = (page: ReturnType<typeof draw>) => {
    const points = page.all('.xy-dots circle').map((dot) => ['cx', 'cy'].map((key) => Number(dot.getAttribute(key))));
    const { wrong, boxes } = names(page);
    return [
      ...wrong.filter((text) => !text.endsWith('on the mark')),
      ...boxes.flatMap(({ text, box: [a, b, c, d] }) => (points.some(([x, y]) => x > a - 3 && x < c + 3 && y > b - 3 && y < d + 3) ? [text + ' on a dot'] : [])),
    ];
  };
  const pointed = (page: ReturnType<typeof draw>) => page.texts(".xy-name[data-kind='dot']");

  test('never lie on a line, a dot or another name, wherever the mark is, and those at the mark are all there or none is', () => {
    let some = 0;
    for (const item of [power, lowest]) {
      for (const mark of speeds.filter((_, i) => i % 3 === 0)) {
        const page = draw(item(mark, item === lowest ? { rules: [] } : {}));
        expect(covered(page), String(mark)).toEqual([]);
        const { dots = [] } = item(mark);
        expect([0, dots.length], String(mark)).toContain(pointed(page).length);
        some += pointed(page).length;
        // What is not on the drawing is in the row below it and in the words.
        for (const [name] of dots) expect(page.q('.xy-said').textContent).toContain(`Point ${name}: `);
        expect(page.all('.xy-read b')).toHaveLength(1 + must(item(mark).lines).length);
        page.el.remove();
      }
    }
    expect(some).toBeGreaterThan(20);
  });

  test('one with no free place near it is left off, and the curve and the rule beside it are whole', () => {
    const page = draw(lowest(50));
    expect(pointed(page)).toEqual([]);
    expect(page.all('.xy-dots circle')).toHaveLength(1);
    expect(page.texts('.xy-read > span').join()).toContain('Power required1.06');
    expect(page.q('.xy-said').textContent).toContain('Point Your selected speed: Airspeed 50 kt, 1.064.');
    expect(covered(page)).toEqual([]);
  });

  test('come and go a few times at most while the mark is dragged there and back, and do not leap', () => {
    for (const item of [power, lowest]) {
      const page = draw(item(35));
      let [was, turns, leaps] = [names(page), 0, 0];
      for (const mark of [...speeds, ...[...speeds].reverse()]) {
        page.again(item(mark));
        const now = names(page);
        expect(covered(page).filter((text) => !text.startsWith('Minimum')), String(mark)).toEqual([]);
        const [a, b] = [was, now].map(({ boxes }) => boxes.filter(({ kind }) => kind === 'dot'));
        if (a.length !== b.length) turns++;
        else b.forEach(({ box }, i) => (leaps += Number(Math.hypot((box[0] + box[2] - a[i].box[0] - a[i].box[2]) / 2, box[1] - a[i].box[1]) > 25)));
        was = now;
      }
      expect(turns).toBeLessThanOrEqual(8);
      expect(leaps).toBeLessThanOrEqual(4);
      // A step and back, anywhere, leaves the names as they were.
      for (const mark of speeds.filter((_, i) => i % 4 === 1)) {
        const there = [mark, mark - 1, mark, mark - 1, mark].map((at) => {
          page.again(item(at));
          return names(page).boxes.map(({ text, box }) => text + box.map(Math.round).join());
        });
        expect(there[4], String(mark)).toEqual(there[2]);
      }
      page.el.remove();
    }
    // Some 400 drawings, each laid out by a browser: seconds alone, and more beside other work.
  }, 60_000);

  test('one that does not move with the mark stands off with a line to its point, and keeps its name as the mark passes', () => {
    const at = (v: number) => must(lowest(v).dots)[0][2];
    const item = (mark: number) => lowest(mark, { rules: [], dots: [['Minimum power', 65, at(65), 'info']] });
    const page = draw(item(120));
    expect(covered(page)).toEqual([]);
    const [lead, ...others] = page.all('.xy-leads line');
    expect(others).toEqual([]);
    expect(lead.getAttribute('data-paint')).toBe('info');
    const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((key) => Number(lead.getAttribute(key)));
    const [cx, cy] = ['cx', 'cy'].map((key) => Number(page.q('.xy-dots circle').getAttribute(key)));
    expect(Math.hypot(x1 - cx, y1 - cy)).toBeCloseTo(6, 0);
    const [a, b, c, d] = names(page).of('Minimum power');
    expect(x2 >= a - 3 && x2 <= c + 3 && y2 >= b - 3 && y2 <= d + 3).toBe(true);
    // The line leaves the curve at once.
    expect(Math.hypot(x2 - cx, y2 - cy)).toBeLessThan(90);
    expect(y2).toBeLessThan(cy - 12);
    for (let mark = 120; mark >= 40; mark--) {
      page.again(item(mark));
      expect(pointed(page), String(mark)).toEqual(['Minimum power']);
      expect(covered(page), String(mark)).toEqual([]);
    }
    // A name beside its point has no such line.
    expect(draw({ ...machine, lines: undefined }).all('.xy-leads line')).toEqual([]);
  });

  test('one at the mark that is on no line keeps its name, whatever is under it', () => {
    const page = draw(lowest(50, { dots: [['Your engine at this height', 50, 1.12, 'bad']] }));
    expect(pointed(page)).toEqual(['Your engine at this height']);
  });

  test('one whose place is rounded does not blink while the mark is moved in finer steps', () => {
    const item = (mark: number) => {
      const near = Math.round(mark);
      const { dots } = lowest(near);
      return lowest(mark, { dots, rules: [], slide: [35, 140, 1050] });
    };
    const page = draw(item(45));
    const seen = Array.from({ length: 200 }, (_, i) => {
      const mark = 45 + i / 10;
      page.again(item(mark));
      expect(covered(page), String(mark)).toEqual([]);
      return pointed(page).length;
    });
    expect(seen.filter((count, i) => i && count !== seen[i - 1]).length).toBeLessThanOrEqual(2);
  });

  test('make way for the handle when it is moved on to their point', () => {
    const item = (at: number): PlotItem => ({
      label: 'Drag',
      dots: [['Best glide', 30, 40], ['Stall limit', 60, 60]],
      handle: [60, at],
      drag: true,
      grid: [0, 100, 100, 0, 100, 100],
      xMin: 0,
      xMax: 100,
      yMin: 0,
      yMax: 100,
    });
    const page = draw(item(20));
    for (let at = 20; at <= 95; at++) {
      page.again(item(at));
      const [x, y] = ['cx', 'cy'].map((key) => Number(page.q('.xy-grip').getAttribute(key)));
      const [a, b, c, d] = names(page).of('Stall limit');
      expect(x > a - 8 && x < c + 8 && y > b - 8 && y < d + 8, String(at)).toBe(false);
    }
  });

  test('do not lie on a line that is only one point', () => {
    const page = draw({
      label: 'Two readings',
      lines: [['', [[53, 50]]]],
      dots: [['Second reading', 50, 50]],
      xMin: 0,
      xMax: 100,
      yMin: 0,
      yMax: 100,
    });
    const { left, top } = page.frame();
    const [x, y] = ['cx', 'cy'].map((key) => Number(page.q('.xy-lines circle').getAttribute(key)));
    const [a, b, c, d] = names(page).of('Second');
    expect(left + x > a - 3 && left + x < c + 3 && top + y > b - 3 && top + y < d + 3).toBe(false);
  });

  test('stay within the column, however many there are in one place', () => {
    const page = draw({
      label: 'Twelve',
      dots: Array.from({ length: 12 }, (_, i) => ['Point with a rather long name ' + i, 50 + 3 * Math.cos(i), 50 + 3 * Math.sin(i)] as const),
      xMin: 0,
      xMax: 100,
      yMin: 0,
      yMax: 100,
    });
    const width = Number(must(page.q('.xy-svg').getAttribute('viewBox')).split(' ')[2]);
    const { boxes } = names(page);
    expect(boxes).toHaveLength(12);
    expect(boxes.filter(({ box: [from, , to] }) => from < 0 || to > width)).toEqual([]);
  });

  test('stand clear of the edges of regions where there is room further off', () => {
    // Bands too narrow for a name, with a point on the edge between two of them.
    const page = draw({
      label: 'Bands',
      areas: [30, 35, 40, 45, 50, 55].map((low) => ['', [[10, low], [10, low + 5], [90, low + 5], [90, low]], 'good'] as const),
      dots: [['Loaded', 50, 45]],
      xMin: 0,
      xMax: 100,
      yMin: 0,
      yMax: 100,
    });
    const { top } = page.frame();
    const heights = page.all('.xy-areas polygon').flatMap((el) => must(el.getAttribute('points')).split(' ').map((pair) => Number(pair.split(',')[1]) + top));
    const [, high, , low] = names(page).of('Loaded');
    expect(heights.filter((y) => y > high && y < low)).toEqual([]);
    expect(page.all('.xy-leads line')).toHaveLength(1);
  });
});

describe('a line that goes straight up', () => {
  const item = margin(45, { gap: undefined });
  const up: PlotItem = { ...item, lines: [...(item.lines ?? []), ['Margin', [[45, 57.1], [45, 67.5]], 'signal']] };
  test('has no value at the mark, in the row, on the line or in words', () => {
    const { texts, all, q } = draw(up);
    expect(texts('.xy-read > span')).toEqual(['Bank45°', 'You67.5 kt', 'Stall57.1 kt']);
    expect(all('.xy-at circle')).toHaveLength(2);
    expect(q('input').getAttribute('aria-valuetext')).toBe('45°, You 67.5 kt, Stall 57.1 kt');
    expect(describePlot(up)).toContain('Marked: Bank 45°: You 67.5 kt, Stall 57.1 kt.');
    // It is still a line of the plot.
    expect(describePlot(up)).toContain('Line Margin: starts at 57.1 kt at 45°');
  });

  test('those after it keep their colors, and without room for the names the key has its name', () => {
    const [you, stall] = up.lines ?? [];
    const { all, texts } = draw({ ...up, lines: [['Straight up at this bank angle', [[45, 57.1], [45, 67.5]]], [you[0], you[1]], [stall[0], stall[1]]] });
    expect(all('.xy-read > span').map((cell) => cell.getAttribute('data-series'))).toEqual([null, '1', '2']);
    expect(all('.xy-at circle').map((dot) => dot.getAttribute('data-series'))).toEqual(['1', '2']);
    expect(texts('.xy-key span')).toEqual(['Straight up at this bank angle']);
  });
});

describe('a line with gaps', () => {
  const sales: PlotItem = {
    label: 'Two shops',
    xTitle: 'Month',
    yTitle: 'Sales ($)',
    lines: [
      ['Old', [[1, 5], [2, 6], [3, null], [4, 9], [5, null], [6, 3], [7, 4]]],
      ['New', [[1, 1], [7, 7]]],
    ],
    mark: 3,
    scrub: true,
    slide: [1, 7, 6],
    xMin: 1,
    xMax: 7,
    yMin: 0,
    yMax: 10,
  };
  const row = (texts: (selector: string) => (string | null)[]) => texts('.xy-read > span');

  test('names an explicit gap at a labeled tick and keeps a recorded zero at its own tick', () => {
    const daily: PlotItem = {
      label: 'Rain',
      xTitle: 'Day',
      yTitle: 'Rain (mm)',
      lines: [['Rain', [[1, 2], [2, 0], [3, null], [4, 5], [5, 1]]]],
      xMin: 1, xMax: 5, yMin: 0, yMax: 5,
      xTicks: [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri']],
    };
    const { q, texts, all, again } = draw(daily);
    expect(texts('.xy-key span')).toEqual(['Gap at Wed']);
    expect(describePlot(daily)).toContain('Gap at Wed.');
    expect(all('.xy-lines polyline')).toHaveLength(2);

    const movable: PlotItem = { ...daily, scrub: true, slide: [1, 5, 4], mark: 3 };
    again(movable);
    expect(texts('.xy-read b')).toEqual(['Wed (3)', '–']);
    expect(q('input').getAttribute('aria-valuetext')).toBe('Wed (3), Rain no value');
    expect(describePlot(movable)).toContain('Marked: Day Wed (3): Rain no value.');
    expect(all('.xy-at circle')).toHaveLength(0);

    again({ ...movable, mark: 2 });
    expect(texts('.xy-read b')).toEqual(['Tue (2)', '0 mm']);
    expect(q('input').getAttribute('aria-valuetext')).toBe('Tue (2), Rain 0 mm');
    expect(all('.xy-at circle')).toHaveLength(1);

    again({ ...movable, lines: [['Rain', [[1, 2], [2, 0], [3, 0], [4, 5], [5, 1]]]] });
    expect(q<HTMLElement>('.xy-key').hidden).toBe(true);
    expect(texts('.xy-key span')).toEqual([]);
    expect(texts('.xy-read b')).toEqual(['Wed (3)', '0 mm']);
    expect(all('.xy-lines polyline')).toHaveLength(1);
  });

  test('a gap names only the affected line and never guesses which other samples were missing', () => {
    const named: PlotItem = {
      ...sales,
      xTicks: [[2.5, 'Early'], [3, 'March'], [4, 'April']],
    };
    const { texts, again } = draw(named);
    expect(texts('.xy-key span')).toEqual(['Old · Gap at March']);
    again({ ...named, lines: [['Old', [[1, 5], [3, null], [4, 9], [2, 3]]]] });
    expect(texts('.xy-key span')).toEqual([]);
    again({ ...named, lines: [['Old', [[1, 5], [3, 5], [3, null], [3, 2], [5, 2]]]] });
    expect(texts('.xy-key span')).toEqual([]);
  });

  test('stops before each and goes on after it, and a point between two of them is a dot', () => {
    const { q, all } = draw(sales);
    // One element for each line, in its color.
    expect(all('.xy-lines > *').map((el) => [el.localName, el.getAttribute('data-series')])).toEqual([['g', '0'], ['polyline', '1']]);
    const parts = Array.from(q('.xy-lines > g').children);
    expect(parts.map((el) => el.localName)).toEqual(['polyline', 'circle', 'polyline']);
    expect(parts.map((el) => el.getAttribute('points')?.split(' ').length)).toEqual([2, undefined, 2]);
    expect(Number(parts[1].getAttribute('r'))).toBeGreaterThanOrEqual(3);
  });

  test('has no value in a gap: in the row, on the line and in words', () => {
    const { q, texts, all, again } = draw(sales);
    expect(row(texts)).toEqual(['Month3', 'Old–', 'New$3']);
    expect(all('.xy-at circle')).toHaveLength(1);
    expect(q('input').getAttribute('aria-valuetext')).toBe('3, Old no value, New $3');
    expect(describePlot(sales)).toContain('Marked: Month 3: Old no value, New $3.');
    // Nor anywhere on the way across it, and at its ends the line says what it is there.
    for (const [mark, old] of [[2, '$6'], [2.01, '–'], [3.99, '–'], [4, '$9'], [4.5, '–'], [6, '$3'], [6.5, '$3.50']] as const) {
      again({ ...sales, slide: [1, 7, 600], mark });
      expect(row(texts)[1], String(mark)).toBe('Old' + old);
      expect(all('.xy-at circle'), String(mark)).toHaveLength(old === '–' ? 1 : 2);
    }
  });

  test('has its name at its end, and says in words where nothing is known', () => {
    const { texts, frame, all } = draw(sales);
    expect(texts(".xy-name[data-kind='line']")).toEqual(['Old', 'New']);
    expect(Number(all(".xy-name[data-kind='line']")[0].getAttribute('x'))).toBeGreaterThan(frame().left + frame().across);
    expect(describePlot(sales)).toContain('Line Old: starts at $5 at 1, ends at $4 at 7, lowest $3 at 6, highest $9 at 4, with no value between 2 and 4, or 4 and 6.');
    const many: PlotItem = { ...sales, lines: [['Old', Array.from({ length: 21 }, (_, i) => [1 + i * 0.3, i % 2 ? null : 5] as const)]] };
    expect(describePlot(many)).toContain(', with 10 gaps.');
  });

  test('no name lies on a point between two gaps', () => {
    const { q, all } = draw({ ...sales, lines: [['Old', [[1, 5], [3, null], [4, 5], [5, null], [7, 5]]]], dots: [['Here', 3.9, 5]], mark: undefined, scrub: undefined, slide: undefined });
    const dot = q('.xy-lines circle');
    const [cx, cy] = ['cx', 'cy'].map((key, k) => Number(dot.getAttribute(key)) + Number(q('.xy-field').getAttribute('xy'[k])) + 2);
    for (const name of all('.xy-name')) {
      const [x, y] = ['x', 'y'].map((key) => Number(name.getAttribute(key)));
      const wide = must(name.textContent).length * 6.7;
      const from = { start: x, middle: x - wide / 2, end: x - wide }[must(name.getAttribute('text-anchor'))] ?? NaN;
      expect(cx > from && cx < from + wide && cy > y - 11 && cy < y + 4, must(name.textContent)).toBe(false);
    }
  });

  test('a bracket to it is not there in a gap', () => {
    const { q, again } = draw({ ...sales, gap: [1, 0, 'Lead'] });
    expect(q('.xy-gap').getAttribute('display')).toBe('none');
    again({ ...sales, gap: [1, 0, 'Lead'], mark: 4 });
    expect(q('.xy-gap').hasAttribute('display')).toBe(false);
    expect(q('.xy-said').textContent).toContain('Lead $5 from New to Old');
  });

  test('the row below the plot stays as it is, and its elements too, while the mark goes over a gap', () => {
    const { q, all, again } = draw(sales);
    const [line, cells] = [q('.xy-lines > g'), all('.xy-read > span')];
    again({ ...sales, mark: 4 });
    expect(q('.xy-lines > g')).toBe(line);
    expect(all('.xy-read > span')).toEqual(cells);
    // One that is whole again is a line again.
    again({ ...sales, lines: [['Old', [[1, 5], [7, 4]]]] });
    expect(all('.xy-lines > *').map((el) => el.localName)).toEqual(['polyline']);
  });

  test('its parts have the dash of the line where a key names it', () => {
    const long = 'A name with no room beside the plot';
    const { all } = draw({ ...sales, lines: [[long, [[1, 1], [7, 7]]], [long + ' too', [[1, 5], [2, 6], [3, null], [4, 9], [5, 8]]]] });
    expect(all('.xy-lines > g > polyline').map((el) => el.getAttribute('data-dash'))).toEqual(['1', '1']);
  });
});

describe('an amount as far off as a place can be', () => {
  const far = 1e100;
  const growth: PlotItem = { label: 'Growth', lines: [['e', [[0, 1], [100, 5], [200, far], [300, -far]]]], mark: 200, xMin: 0, xMax: 300, yMin: 0, yMax: 10 };
  test('is said to be more than that, and so is the line on its way there', () => {
    const { texts, again } = draw(growth);
    expect(texts('.xy-read b')).toEqual(['200', 'over 10¹⁰⁰']);
    again({ ...growth, mark: 150 });
    expect(texts('.xy-read b')).toEqual(['150', 'over 5 × 10⁹⁹']);
    again({ ...growth, mark: 300 });
    expect(texts('.xy-read b')).toEqual(['300', 'under -10¹⁰⁰']);
    // Up to where it leaves for there it is what it is.
    for (const [mark, text] of [[50, '3'], [100, '5']] as const) {
      again({ ...growth, mark });
      expect(texts('.xy-read b')[1]).toBe(text);
    }
    expect(describePlot({ ...growth, yTitle: 'Cost ($)' })).toContain('highest over $');
  });
  test('has no bracket to it, because how far apart the two are is not known', () => {
    const lines: PlotItem['lines'] = [...(growth.lines ?? []), ['f', [[0, 2], [100, 3], [300, far]]]];
    const { q, again } = draw({ ...growth, lines, gap: [0, 1, 'Lead'] });
    for (const mark of [150, 200, 250]) {
      again({ ...growth, lines, gap: [0, 1, 'Lead'], mark });
      expect(q('.xy-gap').getAttribute('display'), String(mark)).toBe('none');
      expect(q('.xy-said').textContent).not.toContain('Lead');
    }
    again({ ...growth, lines, gap: [0, 1, 'Lead'], mark: 100 });
    expect(q('.xy-gap').hasAttribute('display')).toBe(false);
    expect(q('.xy-said').textContent).toContain('Lead -2 from e to f');
  });
});

describe('the gap at the mark', () => {
  const points = (el: Element) => must(el.getAttribute('points')).split(' ').map((pair) => pair.split(',').map(Number));
  test('is a bracket from one line to the other, with the difference', () => {
    const { q, all, texts } = draw(margin(45));
    expect(texts(".xy-name[data-kind='gap']")).toEqual(['Margin 10.4 kt']);
    const corners = points(q('.xy-gap'));
    expect(corners).toHaveLength(4);
    const heights = all('.xy-at circle').map((dot) => Number(dot.getAttribute('cy')));
    expect([corners[0][1], corners[3][1]]).toEqual([Math.min(...heights), Math.max(...heights)]);
    const pole = Number(q('.xy-pole').getAttribute('x1'));
    expect(Math.abs(corners[1][0] - pole)).toBeGreaterThan(Math.abs(corners[0][0] - pole));
    expect(q('.xy-said').textContent).toContain('Marked: Bank 45°: You 67.5 kt, Stall 57.1 kt, Margin 10.4 kt from Stall to You.');
    expect(q('input').getAttribute('aria-valuetext')).toBe('45°, You 67.5 kt, Stall 57.1 kt, Margin 10.4 kt');
  });

  test('is below zero once the first has passed the second, and needs no name', () => {
    expect(draw(margin(63)).texts(".xy-name[data-kind='gap']")).toEqual(['Margin -3.8 kt']);
    expect(draw(margin(45, { gap: [0, 1, ''] })).texts(".xy-name[data-kind='gap']")).toEqual(['-10.4 kt']);
  });

  test('goes to a rule across as well', () => {
    const { texts, q } = draw(margin(30, { gap: [1, 3, 'To Va'], rules: [['Best', 'x', 20], ['Va', 'y', 75]] }));
    expect(texts(".xy-name[data-kind='gap']")).toEqual(['To Va 23.4 kt']);
    expect(q('.xy-said').textContent).toContain('To Va 23.4 kt from Stall to Va.');
  });

  test('stops at the edge of the plot, without an arm there', () => {
    const { q, frame, texts } = draw(margin(45, { yMax: 65 }));
    const corners = points(q('.xy-gap'));
    expect(corners).toHaveLength(3);
    expect(corners[0][1]).toBe(frame().top);
    expect(texts(".xy-name[data-kind='gap']")).toEqual(['Margin 10.4 kt']);
  });

  test('is not there without a mark or where a line has ended', () => {
    const { q, texts, again } = draw(margin(45, { mark: undefined, scrub: undefined, slide: undefined }));
    expect(q('.xy-gap').getAttribute('display')).toBe('none');
    again(margin(45, { lines: [['You', [[0, 67.5], [40, 67.5]]], ['Stall', [[0, 48], [64, 72]]]] }));
    expect(q('.xy-gap').getAttribute('display')).toBe('none');
    expect(texts(".xy-name[data-kind='gap']")).toEqual([]);
    expect(q('.xy-said').textContent).not.toContain('Margin');
    again(margin(45));
    expect(q('.xy-gap').hasAttribute('display')).toBe(false);
  });
});

describe('the ticks an answer chose, and the ends of an axis', () => {
  const box = (more: Partial<PlotItem>): PlotItem => ({ label: 'A', dots: [['', 4, 800]], xMin: 0, xMax: 7, yMin: 0, yMax: 3500, ...more });
  test('are there and no others, with a line of the grid each', () => {
    const { texts, all } = draw(box({ xTicks: [1, 3, 5], yTicks: [500, 1000, [3000, 'VFR above']] }));
    expect(texts('.xy-tick')).toEqual(['500', '1,000', 'VFR above', '1', '3', '5']);
    expect(all('.xy-grid line')).toHaveLength(7);
    expect(describePlot(box({ yTicks: [500, [3000, 'VFR above']], yTitle: 'Ceiling (ft)' }))).toContain('On Ceiling: VFR above at 3,000 ft.');
    expect(describePlot(box({ yTicks: [500] }))).not.toContain('On Up');
  });

  test('are written as they were given, and words too long for the side give way to the number', () => {
    expect(draw(box({ xTicks: [0.5, 1.25, 3] })).texts('.xy-tick').slice(-3)).toEqual(['0.5', '1.25', '3']);
    expect(draw(box({ yMax: 40000, yTicks: [0, 18000, 29000], xTicks: [1] })).texts('.xy-tick')).toEqual(['0', '18k', '29k', '1']);
    expect(draw(box({ yMax: 40000, yTicks: [18250, 29000], xTicks: [1] })).texts('.xy-tick')).toEqual(['18,250', '29,000', '1']);
    expect(draw(box({ yTicks: [[1000, 'Marginal visual rules']], xTicks: [1] })).texts('.xy-tick')).toEqual(['1,000', '1']);
    // Those with no room are left out.
    expect(draw(box({ yTicks: [500, 510, 1000], xTicks: [1, 1.05, 2] })).texts('.xy-tick')).toEqual(['500', '', '1,000', '1', '', '2']);
  });

  test.each<[Partial<PlotItem>, string[]]>([
    [{ xMin: 30, xMax: 90 }, ['30', '40', '50', '60', '70', '80', '90']],
    [{ xMin: 2.36, xMax: 2.64 }, ['2.36', '2.40', '2.45', '2.50', '2.55', '2.60', '2.64']],
    // No room next to 60, and nothing one would read.
    [{ xMin: 0, xMax: 62 }, ['0', '20', '40', '60']],
    [{ xMin: 0, xMax: 73.48231 }, ['0', '20', '40', '60']],
    [{ xMin: 0, xMax: 70 }, ['0', '20', '40', '60', '70']],
    [{ xMin: 0.5, xMax: 7 }, ['0.5', '2', '4', '6', '7']],
    [{ xMin: 2, xMax: 2000, logX: true }, ['2', '10', '100', '1k', '2k']],
  ])('an end the answer gave has its figure where there is room: %j', (axis, texts) => {
    const page = draw({ label: 'A', lines: [['', [[must(axis.xMin), 1], [must(axis.xMax), 2]]]], xMin: 0, xMax: 1, yMin: 0, yMax: 4, ...axis });
    expect(page.texts('.xy-tick').filter(Boolean).slice(-texts.length)).toEqual(texts);
    expect(page.texts('.xy-tick')).toHaveLength(5 + texts.length);
  });

  test('an end up the side has one too', () => {
    expect(draw(box({})).texts('.xy-tick').slice(0, 5)).toEqual(['0', '1,000', '2,000', '3,000', '3,500']);
    expect(draw(box({ yMax: 3100 })).texts('.xy-tick').slice(0, 5)).toEqual(['0', '1,000', '2,000', '3,000', '0']);
  });
});

describe('years on an axis', () => {
  const eras = (more: Partial<PlotItem> = {}): PlotItem => ({
    label: 'A', xTitle: 'Year', lines: [['', [[1995, 1000], [2015, 4000]]]], dots: [['Founded', 2005, 2500]], mark: 2005,
    xMin: 1995, xMax: 2015, yMin: 0, yMax: 4000, ...more,
  });
  /** What the first and the last tick across say, and the flag of the mark. */
  const across = (more: Partial<PlotItem>) => {
    const { texts, q } = draw(eras(more));
    const ticks = texts('.xy-tick').filter(Boolean);
    return [ticks[ticks.length - 1], q('.xy-flag text').textContent];
  };
  test('a year is written 2005 on the ticks, on the flag and in words, and an amount keeps its thousands apart', () => {
    const page = draw(eras());
    expect(page.texts('.xy-tick')).toEqual(['0', '1,000', '2,000', '3,000', '4,000', '1995', '2000', '2005', '2010', '2015']);
    expect(page.q('.xy-flag text').textContent).toBe('2005');
    const words = describePlot(eras());
    expect(words).toContain('Year from 1995 to 2015.');
    expect(words).toContain('starts at 1,000 at 1995');
    expect(words).toContain('Marked: Year 2005: ');
    expect(words).not.toMatch(/1,995|2,0[01]\d/);
    // Ticks the answer chose, and an end that is not round.
    expect(draw(eras({ xTicks: [1995, 2004] })).texts('.xy-tick').slice(-2)).toEqual(['1995', '2004']);
    expect(across({ xMax: 2013 })).toEqual(['2013', '2005']);
  });
  test.each(['Year', 'Year built', 'Model year', 'Calendar year (AD)', 'Time (years)', 'Founded', '', 'Tax year'])('an axis named "%s" holds them', (xTitle) => {
    expect(across({ xTitle })).toEqual(['2015', xTitle.endsWith('(AD)') ? '2005 AD' : '2005']);
  });
  test.each(['Weight (lb)', 'Weight, lb', 'Altitude in ft', 'Cost ($/year)', 'Cost per year', 'Income by year', 'Year-end balance', 'Sales this year'])(
    'an axis named "%s" holds amounts',
    (xTitle) => {
      expect(across({ xTitle })[0]).toMatch(/^2,015/);
      expect(across({ xTitle })[1]).toMatch(/^\$?2,005/);
    }
  );
  test('one named for years has them wherever it begins, and one without a name only where every tick is a year of our time', () => {
    const old = { lines: [['', [[0, 1], [2000, 2]]]] as PlotItem['lines'], dots: [], xMin: 0, xMax: 2000, mark: 1066 };
    expect(across(old)).toEqual(['2000', '1066']);
    for (const xTitle of ['', 'Years since the start']) expect(across({ ...old, xTitle })[1]).toBe('1,066');
    expect(across({ ...old, xTitle: 'Time (years)' })[1]).toBe('1,066 years');
    expect(across({ xTitle: '', xMin: 1995, xMax: 2400 })[0]).toBe('2,400');
    // Up the side as well.
    const up = describePlot(eras({ yTitle: 'Year built', yMin: 1900, yMax: 2000, lines: [['', [[1995, 1950], [2015, 1960]]]], dots: [] }));
    expect(up).toContain('Year built from 1900 to 2000.');
    expect(up).toContain('Marked: Year 2005: Year built 1955.');
  });
});

describe('the unit of an axis', () => {
  const read = (yTitle: string) =>
    draw({ label: 'A', yTitle, lines: [['Old', [[0, 40], [10, 40]]]], mark: 5, xMin: 0, xMax: 10, yMin: 0, yMax: 50 }).texts('.xy-read b')[1];
  test.each([
    'typical', 'lower is better', 'n = 30', '2019–2024', '0 to 10', 'log scale', 'estimated', 'p95', 'not to scale', 'indicated', 'approx.', '×1000', 'seasonal', 'kt, calibrated',
  ])('is not (%s)', (text) => {
    expect(read(`Seconds (${text})`)).toBe('40');
  });
  test.each([
    's', 'kt', 'ms', 'in aft of datum', 'lb-ft', '1/s', 'm/s²', 'thousands', 'gal', 'people', 'per month', 'active users', 'KIAS', 'ft MSL', 'hours', 'kWh', 'kilopascal',
  ])('is (%s)', (text) => {
    expect(read(`Amount (${text})`)).toBe(`40${/^\p{L}/u.test(text) ? ' ' : ''}${text}`);
  });
  test.each([
    ['$', '$40'], ['$M', '$40M'], ['US$', 'US$40'], ['$ per 30 days', '$40 per 30 days'], ['€/kWh', '€40/kWh'],
  ])('is a currency (%s)', (text, said) => {
    expect(read(`Amount (${text})`)).toBe(said);
  });
  test('money has the sign before the number in the flag, the readout and the words', () => {
    const cost: PlotItem = {
      label: 'Cost', xTitle: 'Budget ($)', yTitle: 'Cost ($)',
      lines: [['Now', [[0, 0], [2000, 26557.2]]], ['Capped', [[0, 0], [2000, 99.5]]]],
      rules: [['Limit', 'y', 1250.75]], gap: [1, 0, 'saved'],
      mark: 2000, xMin: 0, xMax: 2000, yMin: 0, yMax: 30000,
    };
    const { texts, again } = draw(cost);
    expect(texts('.xy-flag')).toEqual(['$2,000']);
    expect(texts('.xy-read b')).toEqual(expect.arrayContaining(['$2,000', '$26,557', '$99.50']));
    expect(describePlot(cost)).toContain('Line across Limit: Cost $1,251.');
    expect(describePlot(cost)).toContain('Marked: Budget $2,000: Now $26,557, Capped $99.50, saved $26,458 from Capped to Now.');
    // Where the reader put the mark or the point, to the cent.
    again({ ...cost, mark: 1000.5, scrub: true, slide: [0, 2000, 4000] });
    expect(texts('.xy-flag')).toEqual(['$1,000.50']);
    const point: PlotItem = { ...cost, mark: undefined, gap: undefined, handle: [-1000.5, 2500000], drag: true, xMin: -2000 };
    expect(describePlot(point)).toContain('A handle to move: Budget -$1,000.50, Cost $2,500,000.');
    expect(describePlot({ ...point, drag: undefined })).toContain('A handle: Budget -$1,001, Cost $2.5M.');
  });
  test('the difference of two amounts of money agrees with them as they are written', () => {
    const tax = (at: number): PlotItem => ({
      label: 'Tax', yTitle: 'Tax ($)', lines: [['Old', [[0, 0], [1, 2875.6]]], ['New', [[0, 0], [1, 2177.08]]]],
      gap: [1, 0, 'saved'], mark: at, xMin: 0, xMax: 1, yMin: 0, yMax: 3000,
    });
    expect(describePlot(tax(1))).toContain('Old $2,876, New $2,177, saved $699 from New to Old.');
    expect(describePlot(tax(0.01))).toContain('Old $28.76, New $21.77, saved $6.99 from New to Old.');
    expect(describePlot({ ...tax(1), yTitle: 'Tax ($M)', lines: [['Old', [[0, 0], [1, 3.5]]], ['New', [[0, 0], [1, 1.25]]]] })).toContain('saved $2.25M from');
  });
  test('a currency alone is the unit of an axis without a name', () => {
    const cost: PlotItem = { label: 'Cost', xTitle: 'Month', yTitle: '$', lines: [['Total', [[0, 0], [10, 26557.2]]]], mark: 10, xMin: 0, xMax: 10, yMin: 0, yMax: 30000 };
    expect(draw(cost).texts('.xy-read b')).toEqual(['10', '$26,557']);
    expect(describePlot(cost)).toContain('Up from $0 to $30,000.');
  });
  test('what is no unit stays in the name', () => {
    expect(describePlot({ label: 'A', xTitle: 'Seconds (typical)', dots: [['', 1, 1]], xMin: 0, xMax: 2, yMin: 0, yMax: 2 })).toContain('Seconds (typical) from 0 to 2.');
  });
});
