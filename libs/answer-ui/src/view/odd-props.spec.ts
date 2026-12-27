// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest';
import type { ViewItem } from '../api';
import { codeText } from '../parts/code';
import { formulaLongest } from '../parts/formula';
import { view } from '../primitives';
import { readFormula, sayFormula } from './formula-math';
import { renderItems } from './items';
import { describePart, isPart, partLines, partResults, partSettings } from './parts';
import { within } from './within';

// What a frame holds has passed its schema, and nothing else. Numbers may be
// as small, as large or as near to each other as numbers get, and lists and
// texts as long as they may be. The page draws it on its own thread, where
// nothing stops a loop, so no drawing may take long, whatever is in it.

/** What stops a drawing. It is far longer than any takes, also on a machine with too much to do. */
const stop = 10_000;
/** How many milliseconds of work one drawing may be, whatever else the machine does. The most of any here is a third of it. */
const most = 2000;

afterEach(() => document.body.replaceChildren());

/** The same numbers for the same seed, each time. */
function dice(seed: number) {
  let state = seed * 2654435761;
  const roll = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (from: number, to: number) => from + Math.floor(roll() * (to - from + 1));
  const pick = <T,>(list: readonly T[]) => list[whole(0, list.length - 1)];
  return { roll, whole, pick, maybe: (share = 0.5) => roll() < share };
}

const bits = new DataView(new ArrayBuffer(8));
/** The next number up, a rounding error away. */
function next(n: number) {
  if (n === 0) return 5e-324;
  bits.setFloat64(0, n);
  bits.setBigInt64(0, bits.getBigInt64(0) + (n > 0 ? 1n : -1n));
  return bits.getFloat64(0);
}
const odd = [0, -0, 5e-324, -5e-324, 1e-300, 1e-9, 0.1 + 0.2, 0.3, 1 / 3, 1, 7, 90, 359.99999999999994, 1e6, 1e6 + 1e-9, 1e8, 2 ** 53, 1e17, 1e100, -1, -0.7, -1e6, -1e100];
const letters = ['', 'a', 'Wind 270° at 15 kt', 'W', '1 ', ' (', '-1.5e9,', '\u{1f469}\u200d\u{1f680}', '𝒳', 'שלום ', '日本', '[[({', '. ', 'per year '];

/** One item of every kind, or a drawing with its shapes. With `full` each list is as long as it may be, and most texts. */
function maker(seed: number, full: boolean) {
  const { roll, whole, pick, maybe } = dice(seed);
  const num = (low = -1e100, high = 1e100) => {
    const n = maybe(0.7) ? pick(odd) : (roll() - 0.3) * 10 ** whole(-3, 7);
    const near = maybe(0.2) ? next(n) : n;
    return near >= low && near <= high ? near : Math.max(low, Math.min(high, low + roll() * Math.min(1e4, high - low)));
  };
  const text = (long: number, least = 0) => {
    const base = pick(letters);
    const said = base.repeat(full || maybe(0.3) ? Math.ceil(long / (base.length || 1)) : 1).slice(0, long);
    return said.trim().length < least ? 'x' : said;
  };
  const list = <T,>(long: number, of: (i: number) => T, least = 1) =>
    Array.from({ length: full ? long : whole(least, maybe(0.2) ? long : Math.min(long, least + 5)) }, (_, i) => of(i));
  /** Two ends, often almost the same. */
  const ends = (low?: number, high?: number): [number, number] => {
    const from = num(low, high);
    const to = maybe(0.4) ? next(from) : num(low, high);
    return from < to ? [from, to] : to < from ? [to, from] : [from === high ? (low ?? 0) : from, from === high ? from : next(from)];
  };
  const between = ([low, high]: readonly [number, number]) => pick([low, high, Math.min(high, Math.max(low, low + (high - low) * roll()))]);
  const some = (fields: Record<string, () => unknown>, share = 0.4) =>
    Object.fromEntries(Object.entries(fields).flatMap(([key, of]) => (full || maybe(share) ? [[key, of()]] : [])));
  const paint = () => pick(['ink', 'signal', 'good', 'bad', '#aa3300']);
  const turn = () => Math.min(359.99999999999994, num(0, 360));
  const depth = 0;
  const label = text(60, 1);

  const kinds: Record<string, () => object[]> = {
    code: () => {
      // Sometimes one line is all of it, as a file without line breaks is.
      const alone = maybe(0.3);
      const lines = alone ? [text(codeText)] : list(80, () => text(codeText / 80));
      const places = () => lines.flatMap((_, i) => (maybe() ? [i + 1] : [])).concat(lines.length).filter((n, i, all) => n !== all[i - 1]);
      return [{ tag: 'code', depth, lines, ...some({ language: () => pick(['js', 'python', 'json', 'yaml', 'sh', 'diff', 'css', 'html', 'sql', 'toml', 'c', 'dockerfile']), mark: places, skip: places, start: () => whole(0, 999999) }) }];
    },
    tokens: () => {
      const parts = list(40, () => [text(60), text(480), paint()]);
      return [{ tag: 'tokens', depth, label, parts, ...(maybe() ? { mark: whole(0, parts.length - 1), scrub: true } : {}) }];
    },
    plot: () => {
      const [x, y] = [ends(), ends()];
      const [logX, logY] = [x[0] > 0 && maybe(), y[0] > 0 && maybe()];
      const across = () => (maybe() ? between(x) : num(logX ? 5e-324 : -1e100));
      const up = () => (maybe() ? between(y) : num(logY ? 5e-324 : -1e100));
      const series = (long: number, points: number) => list(long, () => [text(120), list(points, () => [across(), up()], 3), paint()], 0);
      // Some have a gap after every other point, as many as there can be.
      const lines = series(6, 256).map(([name, points, tone]) => {
        const holes = maybe(0.3);
        return [name, (points as [number, number][]).map(([x, y], i, all) => (holes && i % 2 && i < all.length - 1 ? [x, null] : [x, y])), tone];
      });
      // Places evenly apart, or on the whole numbers of a step, as far as that has so many.
      const way = ([from, to]: readonly [number, number], most: number, log: boolean) => {
        const step = (to - from) / whole(1, most);
        const count = Math.ceil(to / step - 1e-9) - Math.floor(from / step + 1e-9);
        return !log && maybe() && step > 0 && count > 0 && count <= most ? [from, to, count, step] : [from, to, 100, 0];
      };
      const slide = way(x, 1e5, logX);
      const [gridX, gridY] = [way(x, 9999, logX), way(y, 9999, logY)];
      const mark = between(x);
      const slides = maybe();
      const handle = [between(x), between(y)];
      return [
        {
          tag: 'plot', depth, label, lines, areas: series(6, 256),
          xMin: x[0], xMax: x[1], yMin: y[0], yMax: y[1],
          dots: [['', between(x), between(y)], ...list(11, () => [text(120), across(), up()], 0)],
          rules: list(8, () => (maybe() ? [text(120), 'x', across()] : [text(120), 'y', up()]), 0),
          ...(logX ? { logX } : {}),
          ...(logY ? { logY } : {}),
          ...(maybe() ? { mark, ...(slides ? { scrub: true, slide: slide[3] ? slide : slide.slice(0, 3) } : {}) } : {}),
          ...some({ xTitle: () => text(120), yTitle: () => pick(['Cost ($)', 'Year', text(120)]), handle: () => handle }),
          ...(maybe(0.3) ? { handle, drag: true, grid: [...gridX.slice(0, 3), ...gridY.slice(0, 3), gridX[3], gridY[3]] } : {}),
        },
      ];
    },
    // As far as its layout is quick by itself. It has a spec of its own.
    graph: () => {
      const nodes = Array.from({ length: whole(1, 8) }, () => [text(20), '']);
      const edges = Array.from({ length: whole(0, 8) }, () => [whole(0, nodes.length - 1), whole(0, nodes.length - 1), text(12)]);
      return [{ tag: 'graph', depth, label, nodes, edges, layout: pick(['tree', 'flow', 'ring', 'line', 'stack']) }];
    },
    sequence: () => {
      const actors = list(6, () => text(40, 1));
      const lane = () => whole(0, actors.length - 1);
      const messages = list(32, () => [lane(), lane(), text(240), pick(['', 'reply', 'note'])]);
      return [{ tag: 'sequence', depth, label, actors, messages, ...some({ mark: () => whole(0, messages.length - 1) }) }];
    },
    meter: () => {
      if (maybe(0.3)) return [{ tag: 'meter', depth, label, kind: 'stack', min: 0, parts: list(10, () => [text(120, 1), num(0)]), ...some({ max: () => num(0), unit: () => text(64, 1) }) }];
      const scale = ends();
      const places = list(9, () => between(scale), 2).sort((a, b) => a - b).filter((n, i, all) => !i || n > all[i - 1]);
      const zones = places.slice(1).map((to, i) => [places[i], to, paint()]);
      return [
        {
          tag: 'meter', depth, label, kind: pick(['bar', 'dial']), min: scale[0], max: scale[1], value: maybe() ? between(scale) : num(),
          ...(zones.length ? { zones } : {}),
          ...some({ marks: () => list(8, () => [between(scale), text(80)]), unit: () => text(64, 1), display: () => text(60, 1) }),
        },
      ];
    },
    timeline: () => {
      const axis = ends(-1e8, 1e8);
      const span = () => [between(axis), between(axis)].sort((a, b) => a - b);
      const step = Math.min(2e8, Math.max(5e-324, (axis[1] - axis[0]) / whole(1, 1e5)));
      return [
        {
          tag: 'timeline', depth, label, min: axis[0], max: axis[1],
          spans: list(24, () => [text(120, 1), ...span(), paint(), ...(maybe() ? [text(120, 1)] : [])]),
          ...some({ ticks: () => list(12, () => (maybe() ? [between(axis)] : [between(axis), text(40, 1)])), format: () => pick(['clock', 'duration', 'date']), unit: () => text(64, 1) }),
          ...(maybe() ? { mark: between(axis), step, ...(maybe() ? { scrub: true } : {}) } : {}),
        },
      ];
    },
    formula: () => {
      const line = () => {
        const deep = pick(['ab cd(', 'a^(', '\\frac{ab cd(', '\\sqrt[', '√(ab cd(', '|ab cd(', '√', 'sin ', '-', 'f(', '(', '{', 'a/', 'ab ', '∑', '\\frac', 'x_', 'x^', '12 ft ', '|-', 'lim ', '2(ab ']);
        const shut = pick([')', '}', ']', ')}{2}', ']{y}', '|', '']);
        const depths = whole(1, full ? formulaLongest : 45);
        const more = maybe(0.3) ? pick([' = ', ' + ', ' ', '*']) + text(60) : '';
        return (deep.repeat(depths) + 'x' + shut.repeat(depths) + more).slice(0, formulaLongest);
      };
      return [{ tag: 'formula', depth, label, lines: list(12, line) }];
    },
    steps: () => {
      const items = list(24, () => [text(600, 1), text(600)]);
      return [{ tag: 'steps', depth, label, items, ...some({ mark: () => whole(0, items.length - 1), done: () => items.map(() => maybe()) }) }];
    },
    map: () => {
      const far = pick([1, 1e-9, 4e6]);
      const at = () => (maybe() ? num(-4e6, 4e6) : (roll() - 0.5) * far);
      const size = () => Math.max(5e-324, maybe() ? num(0, 4e6) : roll() * far);
      const sweep = () => {
        const from = turn();
        return [from, from + (roll() - 0.5) * 350 || from + 1];
      };
      return [
        {
          tag: 'map', depth, label,
          places: list(16, () => [text(60, 1), at(), at(), pick(['airport', 'vor', 'fix', 'aircraft', 'point', 'tower']), turn()]),
          ...some({
            tracks: () => list(8, () => [text(80), list(128, (i) => (i && maybe(0.7) ? [at(), at(), pick([-359, 359, 1e-9, 90])] : [at(), at()]), 2), pick(['solid', 'dash', 'ghost'])]),
            rings: () => list(8, () => [at(), at(), size(), text(80)]),
            arcs: () => list(8, () => [at(), at(), size(), ...sweep(), text(80)]),
            sectors: () => list(8, () => [at(), at(), size(), ...sweep(), text(80)]),
            rays: () => list(8, () => [at(), at(), turn(), size(), text(80)]),
            runways: () => list(8, () => [at(), at(), turn(), maybe() ? 0 : size(), pick(['09', '27L', '36'])]),
            span: size, center: () => [at(), at()], unit: () => text(16, 1), wind: () => [turn(), num(0, 999), 'kt'],
          }),
        },
      ];
    },
    cells: () => {
      let left = 128;
      const rows = list(full && maybe() ? 1 : 12, () => {
        const cells = list(Math.min(left, full ? pick([10, 128]) : 16), () => pick([[text(60)], [text(60), text(40)], [text(60), text(40), paint()]]), 0);
        left -= cells.length;
        return [text(40), cells] as const;
      });
      const total = 128 - left;
      const places = () => Array.from({ length: total }, (_, i) => i).filter(() => maybe());
      const held = rows.flatMap(([, cells], i) => (cells.length ? [i] : []));
      const spans = () => list(8, () => {
        const r = pick(held);
        const last = rows[r][1].length - 1;
        return [r, ...[whole(0, last), whole(0, last)].sort((a, b) => a - b), text(40)];
      });
      return [
        {
          tag: 'cells', depth, label, rows,
          ...(held.length ? some({ spans, pointers: () => list(8, () => { const r = pick(held); return [r, whole(-1, rows[r][1].length), text(40)]; }) }) : {}),
          ...(total ? some({ mark: () => [whole(0, total - 1)], dim: () => [0, ...places().filter(Boolean)] }) : {}),
          ...some({ index: () => whole(-1e6, 1e6), columns: () => whole(1, 16), group: () => whole(2, 64), ring: () => true, press: () => true }),
        },
      ];
    },
    compass: () => {
      const needles = list(6, () => [turn(), text(100, 1), paint(), pick(['solid', 'dash', 'ghost'])], 2);
      return [
        {
          tag: 'compass', depth, label, up: turn(), needles,
          ...some({
            gap: () => true,
            sectors: () => list(6, () => { const from = turn(); return [from, maybe() ? next(from + 360 - 1e-9) : from + 90, text(60), '']; }),
            winds: () => list(4, () => [turn(), text(80, 1)]),
            strips: () => list(3, () => [turn(), pick(['9', '09L', '36']), pick(['27', '27R', '18'])]),
          }),
          ...(maybe() ? { change: true, step: num(0.1, 180) } : {}),
        },
      ];
    },
    vectors: () => {
      const arrows = list(6, () => [text(120, 1), turn(), num(0, 1e12), paint(), pick(['to', 'from'])], 2);
      return [
        {
          tag: 'vectors', depth, label, arrows,
          ...some({ sum: () => text(160, 1), angle: () => whole(0, 180), unit: () => text(24, 1) }),
          ...(maybe() ? { resolve: turn(), parts: [text(160, 1), text(160, 1)] } : {}),
          ...(maybe() ? { drag: true, step: num(0.1, 90), lengthStep: Math.max(5e-324, (arrows[0][2] as number) / whole(1, 9999)) } : {}),
        },
      ];
    },
    runway: () => {
      const length = Math.max(5e-324, num(0, 1e6));
      const at = () => between([0, length]);
      const spans = () => list(8, () => {
        const [from, to] = [at(), at()].sort((a, b) => a - b);
        return from < to ? [from, to, text(80), paint()] : [0, length, text(80), paint()];
      });
      return [
        {
          tag: 'runway', depth, label, length, unit: text(12, 1),
          ...some({
            ends: () => ['9L', '27R'], spans, marks: () => list(8, () => [at(), text(80)]), stopway: () => length, clearway: () => Math.max(5e-324, length / 3),
            thirds: () => [0, 3, 6],
          }),
          ...(length > 1e-300 ? some({ displaced: () => length / 3, holdShort: () => length / 2 }) : {}),
          ...(maybe() ? { mark: at(), ...(length / 100 ? { scrub: true, step: length / 100 } : {}) } : {}),
        },
      ];
    },
    player: () => {
      const captions = list(200, () => text(240));
      return [{ tag: 'player', depth, label, change: true, step: whole(0, captions.length - 1), count: captions.length, captions }];
    },
    chart: () => {
      const labels = list(128, () => text(120, 1));
      const edit = maybe(0.6);
      const [min, max] = ends(-2e4, 2e4);
      const series = list(4, () => [text(120), labels.map(() => (edit ? between([min, max]) : num()))]);
      return [{ tag: 'chart', depth, label, kind: pick(['bar', 'line']), labels, series, ...some({ unit: () => pick(['$', text(64)]), mark: () => whole(0, labels.length - 1) }), ...(edit ? { change: true, min, max, step: pick([0.001, 1, 4e4]) } : {}) }];
    },
    table: () => {
      const head = list(8, () => text(600));
      const rows = list(64, () => head.map(() => text(600)));
      return [{ tag: 'table', depth, label, head, rows, ...some({ marks: () => rows.map((_, i) => i), strong: () => head.map((_, i) => i) }) }];
    },
    svg: () => {
      const at = () => num(-4096, 4096);
      const size = () => num(0, 4096);
      const shapes: (() => object)[] = [
        () => ({ tag: 'text', x: at(), y: at(), text: text(40), rotate: num(-360, 360) }),
        () => ({ tag: 'text', x: at(), y: at(), text: text(40), fill: '#113355', size: 'large' }),
        () => ({ tag: 'rect', x: at(), y: at(), width: size(), height: size(), rx: size(), fill: paint(), press: true, label }),
        () => ({ tag: 'circle', cx: at(), cy: at(), r: size(), fill: paint() }),
        () => ({ tag: 'ellipse', cx: at(), cy: at(), rx: size(), ry: size(), stroke: 'ink', strokeWidth: num(0, 16) }),
        () => ({ tag: 'line', x1: at(), y1: at(), x2: at(), y2: at(), arrow: 'both' }),
        () => ({ tag: 'arc', cx: at(), cy: at(), r: size(), from: turn(), to: num(0, 360), arrow: 'both' }),
        () => ({ tag: 'sector', cx: at(), cy: at(), r: size(), inner: size(), from: 0, to: num(0, 360), fill: paint() }),
        () => ({ tag: 'polyline', points: list(128, () => [at(), at()], 2), stroke: 'ink', arrow: 'end' }),
        () => ({ tag: 'polygon', points: list(128, () => [at(), at()], 3), fill: paint() }),
        () => ({ tag: 'path', stroke: 'ink', arrow: 'both', d: 'M0 0' + list(full ? 60 : 9, () => pick(['a1 5e-300 7 1 1 3 3', 'A 9 9 0 01 2 2', 'c1 2 3 4 5 6', 's1 1 9 9', 't4 4', 'h1e-300', 'l0 0', 'z'])).join(' ') }),
      ];
      const width = Math.max(5e-324, size());
      const items: object[] = [];
      let deep = 1;
      while (items.length < (full ? 511 : 30)) {
        if (deep < 8 && maybe(0.1)) items.push({ tag: 'g', depth: deep++, x: at(), y: at(), rotate: num(-360, 360), scale: Math.max(5e-324, num(0, 100)), opacity: roll() });
        else {
          const shape: { tag?: string } = pick(shapes)();
          items.push({ ...shape, depth: deep, ...(shape.tag !== 'text' && maybe(0.2) ? { dash: Math.max(5e-324, num(0, 4096)) } : {}) });
          if (deep > 1 && maybe(0.2)) deep--;
        }
      }
      return [{ tag: 'svg', depth, label, width, height: Math.max(5e-324, size()) }, ...items];
    },
  };
  return kinds;
}

/** Everything the page works out for these items, twice, as a frame that follows another is drawn into the same place. */
function show(host: HTMLElement, items: ViewItem[]) {
  renderItems(host, items, () => undefined);
  for (const p of items)
    if (isPart(p)) {
      describePart(p);
      partResults(p);
      partLines(p);
      partSettings(p);
    }
}

const rounds = 24;
describe.each(Object.keys(maker(1, false)))('%s', (kind) => {
  test.each([
    ['odd numbers and texts', false, rounds],
    ['as much as it may hold', true, 4],
  ])('%s', (_, full, count) => {
    const host = document.body.appendChild(document.createElement('div'));
    let drawn = 0;
    for (let seed = 1; seed <= count; seed++) {
      const items = maker(seed, full)[kind]() as ViewItem[];
      if (!view.safeParse({ type: 'view', items }).success) continue;
      drawn++;
      const start = process.cpuUsage();
      const about = `${kind} with seed ${seed}: ${JSON.stringify(items).slice(0, 2000)}`;
      try {
        within(stop, () => show(host, items));
      } catch (error) {
        throw new Error(`${String(error)}\n${about}`, { cause: error });
      }
      expect(process.cpuUsage(start).user / 1000, about).toBeLessThan(most);
    }
    // Otherwise it says nothing about what is accepted.
    expect(drawn).toBeGreaterThanOrEqual(count / 2);
  }, 60_000);
});

describe('what once held the page still', () => {
  const drawn = (item: object) => {
    const items = [{ depth: 0, label: 'One', ...item }] as ViewItem[];
    expect(view.safeParse({ type: 'view', items }).success).toBe(true);
    const host = document.body.appendChild(document.createElement('div'));
    within(stop, () => show(host, items));
    return host;
  };
  const line = { lines: [['a', [[0, 1], [1, 2]]]], xMin: 0, xMax: 1, yMin: 0, yMax: 2 };
  test.each([
    ['e to the x, far over the end of its axis', { lines: [['e^x', Array.from({ length: 31 }, (_, i) => [i, Math.exp(i)])]], xMin: 0, xMax: 30, yMin: 0, yMax: 100 }],
    ['the tangent at a right angle', { lines: [['tan x', [[0, 0], [45, 1], [90, Math.tan(Math.PI / 2)]]]], xMin: 0, xMax: 90, yMin: 0, yMax: 5 }],
    ['a line that is a thousand million times as wide as its axis', { ...line, lines: [['a', [[-1e9, 1], [1e9, 2]]]] }],
    ['a line from one end of the numbers to the other', { ...line, lines: [['a', [[-1e100, -1e100], [1e100, 1e100]]]] }],
    ['an x axis whose ends are a rounding error apart', { ...line, xMin: 0.3, xMax: 0.1 + 0.2 }],
    ['a y axis whose ends are a rounding error apart', { ...line, yMin: 0.7, yMax: next(0.7) }],
    ['an axis with the smallest length there is', { ...line, xMin: 0, xMax: 5e-324 }],
    ['the same below zero', { ...line, yMin: -5e-324, yMax: 0 }],
  ])('a plot of %s', (_, plot) => {
    const host = drawn({ tag: 'plot', ...plot });
    expect(host.querySelectorAll('.xy-lines > *')).toHaveLength(1);
    expect(host.querySelectorAll('.xy-tick').length).toBeLessThan(30);
  });
  test('a runway with the smallest length there is', () => {
    expect(drawn({ tag: 'runway', unit: 'ft', length: 5e-324 }).textContent).toContain('One');
  });
  // Each language looks for its pieces in a line that may be all of the listing.
  test.each(['js', 'python', 'json', 'html', 'css', 'sql', 'sh', 'console', 'c', 'ruby', 'yaml', 'toml', 'dockerfile', 'diff'])('one long line of %s', (language) => {
    for (const piece of ['}', '"', '${', 'a.', ' - ', '<a ', "'", '\\', 'a: ', ', ']) {
      const start = process.cpuUsage();
      drawn({ tag: 'code', language, lines: [piece.repeat(codeText / piece.length)] });
      expect(process.cpuUsage(start).user / 1000, piece).toBeLessThan(most);
    }
  });
  test('a formula of as many divisions as it may have, on each of its lines', () => {
    const start = process.cpuUsage();
    drawn({ tag: 'formula', lines: Array(12).fill('a/'.repeat(formulaLongest / 2 - 1) + 'b') });
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(most);
  });
  // Each of them took twice as long for every bracket.
  test.each([
    ['brackets after words', 'ab cd(', 'x', ')'],
    ['fractions of brackets after words', '\\frac{ab cd(', 'x', ')}{2}'],
    ['absolute values after words', 'ab cd|', 'x', '|'],
    ['powers', 'a^(', 'x', ')'],
    ['roots in the degrees of roots', '\\sqrt[', 'x', ']{y}'],
  ])('a formula of %s, as deep as it may be', (_, open, middle, close) => {
    // Brackets deeper than 40 are read as text.
    const most = Math.min(40, Math.floor((formulaLongest - 1) / (open + close).length));
    for (const deep of [20, most - 1, most]) {
      const source = open.repeat(deep) + middle + close.repeat(deep);
      expect(within(stop, () => readFormula(source)).length).toBeGreaterThan(0);
      expect(within(stop, () => sayFormula(source))).toContain('x');
      expect(drawn({ tag: 'formula', lines: Array(12).fill(source) }).querySelectorAll('math')).toHaveLength(12);
    }
  });
});
