import type { AnswerUiNode, Frame, ViewItem } from './api';
import { linear } from './view/color';
import { box, histogram, type DistributionItem } from './view/distribution';
import { boxIn, drawnHigh, groupsOf, inGroup, outOf } from './view/group';
import { makeup } from './view/motion';
import { emptyBoxLabel, markOf, rowMarks, rowsOf, startOf } from './view/part';
import { timeText } from './view/text';
import { arcPoints, pathPoints } from './view/path';

// Large areas that flash more than three times in a second can cause a
// seizure (WCAG 2.3.1), and a clock needs nobody to press anything. So the
// client asks here before it shows what a clock did. Nothing is read back
// from the page: the frame alone says about where everything is, on a page of
// the width WCAG judges by. What wraps can get wider on a narrower page, and is
// as wide here as it ever gets. On a grid of points it tells what color each
// one has, and counts how often that turns from light to dark or back. A theme
// can give its tokens any color, so two different ones always count as a turn.
//
// It is one block at a time. Several that flash together are not seen here.

/** Turns of light in a second: two are a flash. */
const most = 6;
const second = 1000;
/** WCAG allows a quarter of 341 by 256 pixels. Less, as this is an estimate. */
const large = 16_384;
const wide = 1024;
/** Each point stands for a square of this size. */
const size = 32;
const enough = large / size ** 2;
const gap = 12;
/** Nothing is narrower than a short word. */
const narrow = 48;

/** Part of the page. What it draws at a point, if anything. */
interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
  at(x: number, y: number): string | undefined;
}
/** A width that no text fills. */
const oneLine = 1e6;
/** Marks the color of letters. They cover only some of what is behind them. */
const letters = 'letters ';
const solid =
  /[\u2580-\u25ff\u2800-\u28ff\u2b00-\u2bff]|\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
/** Signs that leave nearly all of their place empty. A space is in a word's gap. */
const faint = /(?![ &@#%*?])[\p{P}\p{Zs}`^~|ijl]/u;

/** A text, and how high it is. A square or a picture in it is an area. */
function write(
  areas: Area[],
  text: string,
  x: number,
  y: number,
  w: number,
  { tall = 24, color = 'ink' } = {}
) {
  // A flag is two signs.
  const signs =
    text
      .replace(/[ \t\r\n\f]+/g, ' ')
      .match(/\p{Regional_Indicator}{2}|[^]/gu) ?? [];
  if (!signs.length) return 0;
  const each = tall / (solid.test(text) ? 1.5 : 3);
  const line = Math.max(1, Math.floor(w / each));
  const h = Math.ceil(signs.length / line) * tall;
  areas.push({
    x,
    y,
    w: Math.min(line, signs.length) * each,
    h,
    at(px, py) {
      const at = Math.floor(py / tall) * line + Math.floor(px / each);
      const sign = signs[at];
      if (!sign || faint.test(sign)) return undefined;
      return solid.test(sign) ? sign + color : letters + color;
    },
  });
  return h;
}

/** A path or an arc as a line through its corners, which stands for it here. */
const cornered = (p: ViewItem): ViewItem =>
  p.tag === 'path'
    ? { ...p, points: pathPoints(p.d) }
    : p.tag === 'arc'
    ? { ...p, points: arcPoints(p) }
    : p;
/** A path has a fill unless it is given a line around it and none. */
const filled = (p: ViewItem) =>
  (p.tag === 'polygon' && !!p.fill) || (p.tag === 'path' && !!(p.fill || !p.stroke));
/** How far a point is inside of a shape, or outside where it is negative. */
function inside(p: ViewItem, x: number, y: number) {
  const { cx = 0, cy = 0, r = 0, rx = 0, ry = 0, points = [] } = p;
  const far = Math.hypot(x - cx, y - cy);
  if (p.tag === 'rect') {
    const { x: left = 0, y: top = 0, width = 0, height = 0 } = p;
    return Math.min(x - left, left + width - x, y - top, top + height - y);
  }
  if (p.tag === 'circle') return r - far;
  if (p.tag === 'ellipse')
    return (1 - Math.hypot((x - cx) / rx, (y - cy) / ry)) * Math.min(rx, ry);
  if (p.tag === 'sector') {
    const { inner = 0, to = 0 } = p;
    const from = startOf(p);
    const angle = (Math.atan2(x - cx, cy - y) * 180) / Math.PI;
    const turned = (((angle - from) % 360) + 360) % 360;
    return turned <= to - from ? Math.min(r - far, far - inner) : -Infinity;
  }
  const { x1 = 0, y1 = 0, x2 = 0, y2 = 0 } = p;
  const ends = p.tag === 'line' ? [[x1, y1], [x2, y2]] : points;
  let near = Infinity;
  let turns = 0;
  // A polygon's stroke includes the last side even with an empty interior.
  for (let i = p.tag === 'polygon' || filled(p) ? 0 : 1; i < ends.length; i++) {
    const [ax, ay] = ends[(i || ends.length) - 1];
    const [bx, by] = ends[i];
    const [dx, dy] = [bx - ax, by - ay];
    const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
    const share = Math.min(1, Math.max(0, along));
    near = Math.min(near, Math.hypot(x - ax - share * dx, y - ay - share * dy));
    if (ay <= y !== by <= y && ax + ((y - ay) / dy) * dx > x)
      turns += dy > 0 ? 1 : -1;
  }
  return filled(p) && turns ? near : -near;
}
/** The box a shape is in, in its group: left, top, right and bottom. */
function reach(p: ViewItem): [number, number, number, number] {
  const { cx = 0, cy = 0, r = 0, rx = r, ry = r } = p;
  if (p.tag === 'rect') {
    const { x = 0, y = 0, width = 0, height = 0 } = p;
    return [x, y, x + width, y + height];
  }
  const { x1 = 0, y1 = 0, x2 = 0, y2 = 0 } = p;
  const ends = p.tag === 'line' ? [[x1, y1], [x2, y2]] : p.points;
  if (!ends) return [cx - rx, cy - ry, cx + rx, cy + ry];
  const [xs, ys] = [ends.map(([x]) => x), ends.map(([, y]) => y)];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const scaleOf = (p: ViewItem, w = wide) =>
  Math.min(w / (p.width || 1), drawnHigh(p, w) / (p.height || 1));

function draw(areas: Area[], items: ViewItem[], x: number, y: number, w: number) {
  const { width = 1, height = 1 } = items[0];
  const scale = scaleOf(items[0], w);
  const h = height * scale;
  // It is in the middle, and what lies beside it can be seen.
  const start = x + (w - width * scale) / 2;
  const groups = groupsOf(items);
  for (const [i, item] of items.entries()) {
    if (!i || item.tag === 'g') continue;
    const p = cornered(item);
    const group = groups[i];
    const fill = p.fill ?? p.tone ?? 'ink';
    if (p.tag === 'text') {
      const { text = '' } = p;
      const long = [...text].length * (solid.test(text) ? 10 : p.code ? 7 : 5);
      const [at, line] = inGroup(group, p.x ?? 0, p.y ?? 0);
      const [mid, base] = [start + at * scale, y + line * scale];
      // They begin, end or have their middle there. A turn is not seen here.
      const lead = p.anchor === 'start' ? 0 : p.anchor === 'end' ? long : long / 2;
      write(areas, text, mid - lead, base - 12, oneLine, { tall: 15, color: fill });
      continue;
    }
    const stroke =
      p.stroke ?? (p.tag === 'line' || p.tag === 'arc' ? 'ink' : undefined);
    const half = stroke ? (p.strokeWidth ?? 1) / 2 : 0;
    const unfilled = p.outline || p.tag === 'line' || (!!p.points && !filled(p));
    const [l, t, r, b] = reach(p);
    const [left, top, right, bottom] = boxIn(group, [
      l - half,
      t - half,
      r + half,
      b + half,
    ]);
    const from = Math.max(x, start + left * scale);
    const above = Math.max(y, y + top * scale);
    areas.push({
      x: from,
      y: above,
      w: Math.min(x + w, start + right * scale) - from,
      h: Math.min(y + h, y + bottom * scale) - above,
      at(px, py) {
        const deep = inside(
          p,
          ...outOf(group, (from + px - start) / scale, (above + py - y) / scale)
        );
        if (stroke && Math.abs(deep) <= half) return stroke;
        return deep > 0 && !unfilled ? fill : undefined;
      },
    });
  }
  return h;
}

function plot(areas: Area[], p: ViewItem, x: number, y: number, w: number) {
  const { labels = [], series = [], mark, scrub, label = '', unit = '' } = p;
  const flat = (
    paint: string,
    left: number,
    top: number,
    width: number,
    h: number
  ) => areas.push({ x: left, y: top, w: width, h, at: () => paint });
  const values = series.flatMap(([, list]) => list);
  if (p.change) values.push(p.min ?? 0, p.max ?? 0);
  const low = Math.min(0, ...values);
  const span = Math.max(0, ...values) - low || 1;
  const small = { tall: 18 };
  let top = 16 + Math.max(24, write(areas, label + ' ' + unit, x, y + 16, w));
  if (series.length > 1)
    top += write(areas, series.map(([name]) => name).join(' '), x, y + top, w, small);
  if (p.kind === 'line') {
    const list = series[0]?.[1] ?? [];
    const zero = 1 + low / span;
    // One line has a color below it.
    if (series.length === 1)
      areas.push({
        x: x + 40,
        y: y + top,
        w: w - 40,
        h: 134,
        at(px, py) {
          const along = (px / (w - 40)) * (list.length - 1);
          const [a, b = a] = list.slice(Math.floor(along));
          const here = 1 - (a + (b - a) * (along % 1) - low) / span;
          return py / 134 < zero !== py / 134 < here ? 'tint' : undefined;
        },
      });
    // Below it are the first name, the last one and the one pointed out.
    const names = [labels[0], labels[labels.length - 1], labels[markOf(p) ?? -1]];
    const third = (w - 40) / 3;
    const below = names.map((name = '', i) =>
      write(areas, name, x + 40 + i * third, y + top + 146, third, small)
    );
    return top + 162 + Math.max(...below);
  }
  let down = y + top;
  labels.forEach((name, i) => {
    const top = down;
    const here = !!scrub && i === mark;
    const said: Area[] = [];
    const row = Math.max(
      20 * series.length + 10,
      write(said, name, x, top, w * 0.26, small)
    );
    if (here) flat('tint', x, top, w, row);
    areas.push(...said);
    down += row;
    series.forEach(([, list], s) => {
      const value = list[i];
      const [left, full] = [x + w * 0.28, w * 0.48];
      flat(here ? 'paper' : 'tint', left, top + 20 * s, full, 16);
      flat(
        s ? 'series ' + s : value < 0 && series.length === 1 ? 'ink' : 'signal',
        left + ((Math.min(0, value) - low) / span) * full,
        top + 20 * s,
        (Math.abs(value) / span) * full,
        16
      );
    });
  });
  return down - y;
}

/** The items right inside of one. */
function within(items: ViewItem[], at: number) {
  const found: number[] = [];
  for (let i = at + 1; items[i]?.depth > items[at].depth; i++)
    if (items[i].depth === items[at].depth + 1) found.push(i);
  return found;
}
const wordsOf = ({ tag, type, text = '', label = '', display, options, value = 0 }: ViewItem) =>
  type === 'time'
    ? [label, timeText(value)]
    : tag === 'input' || tag === 'select'
    ? [label, display ?? options?.[value] ?? text]
    : tag === 'choice'
    ? // All of them, side by side.
      [label, options?.join(' ') ?? '']
    : tag === 'metric' || tag === 'note'
    ? [label, text]
    : [text || (tag === 'button' || tag === 'details' ? label : '')];
/** The tags that each draw one thing by themselves, on a line of their own. */
const drawn = [
  'code',
  'tokens',
  'plot',
  'graph',
  'sequence',
  'meter',
  'timeline',
  'formula',
  'steps',
  'map',
  'cells',
  'compass',
  'vectors',
  'runway',
  'player',
  'numberline',
  'strip',
  'distribution',
];
/**
 * One of those, about as the page has it: its name, its words, and a color
 * wherever it has one that an answer can change. A mark, a tick, a zone and
 * the paint of a part, of a cell or of a wedge are such colors. Fine lines
 * are not, and so the arrows, the needles and the tracks are not either.
 */
function part(areas: Area[], p: ViewItem, x: number, y: number, w: number) {
  let down = write(areas, p.label ?? '', x, y, w);
  const band = (paint: string | undefined, h: number, left = x, width = w) => {
    if (paint && width > 0)
      areas.push({ x: left, y: y + down, w: width, h, at: () => paint });
  };
  /** Rows of words, each with the color behind it. */
  const rows = (all: readonly (readonly [text: string, paint?: string])[], tall = 24) => {
    for (const [text, paint] of all) {
      const said: Area[] = [];
      const h = Math.max(tall, write(said, text, x + 16, y + down, w - 32));
      band(paint, h);
      areas.push(...said);
      down += h;
    }
  };
  const mark = markOf(p);
  const share = (at: number, low: number, high: number) =>
    Math.min(1, Math.max(0, (at - low) / (high - low || 1)));
  switch (p.tag) {
    case 'code': {
      const marks = Array.isArray(p.mark) ? p.mark : [];
      const notes = new Map(p.notes);
      rows(
        (p.lines as string[]).map((line, i) => [
          notes.has(i + 1) ? line + '\n' + notes.get(i + 1) : line,
          p.add?.includes(i + 1)
            ? 'good note'
            : p.remove?.includes(i + 1)
            ? 'bad note'
            : marks.includes(i + 1)
            ? 'mark row'
            : 'tint',
        ]),
        20
      );
      break;
    }
    case 'tokens': {
      const parts = (p.parts ?? []) as [string, string, string?][];
      const each = w / (parts.length || 1);
      parts.forEach(([, means, paint], i) =>
        band(i === mark ? 'signal' : means ? paint ?? 'tint' : undefined, 36, x + i * each, each - 4)
      );
      down += 36 + gap;
      rows(p.scrub ? [[parts[mark ?? -1]?.[1] ?? '']] : parts.map(([text, means]) => [text + ' ' + means]));
      break;
    }
    case 'formula':
      rows((p.lines as string[]).map((line, i) => [line, i === mark ? 'mark row' : undefined]), 40);
      break;
    case 'steps':
      rows(
        (p.items ?? []).map(([text, detail], i) => [
          text + ' ' + detail,
          i === mark ? 'tint' : p.done?.[i] ? 'good note' : undefined,
        ]),
        44
      );
      break;
    case 'sequence':
      rows([[p.actors?.join(' ') ?? '', 'tint']]);
      rows(
        (p.messages ?? []).map(([, , text], i) => [text, i === mark ? 'mark row' : undefined]),
        36
      );
      break;
    case 'graph': {
      const nodes = p.nodes ?? [];
      const across = Math.max(1, Math.min(nodes.length, Math.floor(w / 160)));
      nodes.forEach(([text, paint], i) => {
        const [left, top] = [x + (i % across) * 160, Math.floor(i / across) * 64];
        const lit = p.marked?.includes(i) ? 'signal' : paint || 'tint';
        areas.push({ x: left, y: y + down + top, w: 140, h: 44, at: () => lit });
        write(areas, text, left + 8, y + down + top + 10, 124);
      });
      down += Math.ceil(nodes.length / across) * 64;
      break;
    }
    case 'meter': {
      const { min = 0, max = min + 1, value = min } = p;
      const parts = (p.kind === 'stack' ? p.parts ?? [] : []) as [string, number, string?][];
      const sum = parts.reduce((all, [, amount]) => all + amount, 0);
      band('tint', 16);
      let left = 0;
      parts.forEach(([, amount, paint], i) => {
        const wide = (amount / Math.max(sum, max, 1e-9)) * w;
        band(paint ?? 'series ' + i, 16, x + left, wide);
        left += wide;
      });
      for (const [from, to, paint] of p.zones ?? [])
        band(paint, 16, x + share(from, min, max) * w, (share(to, min, max) - share(from, min, max)) * w);
      if (!parts.length) band('signal', 16, x, share(value, min, max) * w);
      down += 16 + gap;
      rows([[`${p.display ?? value} ${p.unit ?? ''}`]]);
      break;
    }
    case 'timeline': {
      const { min = 0, max = min + 1 } = p;
      for (const [name, from, to, paint] of (p.spans ?? []) as [string, number, number, string][]) {
        const left = share(from, min, max) * w;
        band(paint, 24, x + left, Math.max(8, (share(to, min, max) - share(from, min, max)) * w));
        write(areas, name, x + left + 4, y + down + 2, w, { tall: 18 });
        down += 32;
      }
      break;
    }
    case 'plot': {
      const { xMin = 0, xMax = 1, yMin = 0, yMax = 1 } = p;
      const high = 300;
      // A region is about the box around its corners.
      for (const [, points, paint] of p.areas ?? []) {
        const xs = points.map(([px]) => share(px, xMin, xMax));
        const ys = points.map(([, py]) => 1 - share(py, yMin, yMax));
        areas.push({
          x: x + Math.min(...xs) * w,
          y: y + down + Math.min(...ys) * high,
          w: (Math.max(...xs) - Math.min(...xs)) * w,
          h: (Math.max(...ys) - Math.min(...ys)) * high,
          at: () => (paint ?? 'tint') + ' note',
        });
      }
      down += high;
      break;
    }
    case 'map':
    case 'compass': {
      // A square picture. A wedge is about the box from the middle to where it points.
      const high = p.tag === 'map' ? 300 : 220;
      const [cx, cy] = [x + w / 2, y + down + high / 2];
      const wedges =
        p.tag === 'map'
          ? ((p.sectors ?? []) as [number, number, number, number, number, string, string?][]).map(
              ([, , , from, to, , paint]) => [from, to, paint ?? 'tint'] as const
            )
          : ((p.sectors ?? []) as [number, number, string, string][]).map(
              ([from, to, , paint]) => [from, to, paint || 'tint'] as const
            );
      for (const [from, to, paint] of wedges) {
        const turn = (((from + to) / 2) * Math.PI) / 180;
        const [dx, dy] = [(Math.sin(turn) * high) / 2, (-Math.cos(turn) * high) / 2];
        areas.push({
          x: Math.min(cx, cx + dx),
          y: Math.min(cy, cy + dy),
          w: Math.max(size, Math.abs(dx)),
          h: Math.max(size, Math.abs(dy)),
          at: () => paint + ' note',
        });
      }
      down += high;
      break;
    }
    case 'vectors':
      // Lines, and under them what they come to.
      down += 240;
      rows([...(p.sum ? [[p.sum] as const] : []), ...((p.resolve === undefined ? [] : p.parts ?? []) as string[]).map((text) => [text] as const)]);
      break;
    case 'cells': {
      const cells = (p.rows as [string, [string, string?, string?][]][]).flatMap(([, row]) => row);
      const marks = Array.isArray(p.mark) ? p.mark : [];
      const across = Math.max(1, Math.min(p.columns ?? cells.length, Math.floor(w / 44)));
      cells.forEach(([text, , paint], i) => {
        const [left, top] = [x + (i % across) * 44, Math.floor(i / across) * 52];
        const lit = marks.includes(i) ? 'mark row' : paint ?? (p.dim?.includes(i) ? undefined : 'tint');
        if (lit) areas.push({ x: left, y: y + down + top, w: 40, h: 40, at: () => lit });
        write(areas, text, left + 4, y + down + top + 8, 32);
      });
      down += Math.ceil(cells.length / across) * 52;
      break;
    }
    case 'runway': {
      const most = (p.length ?? 1) + (p.stopway ?? 0);
      // Each distance is a bar of its own over the strip.
      for (const [from, to, name, paint] of (p.spans ?? []) as [number, number, string, string][]) {
        const left = share(from, 0, most) * w;
        band(paint, 16, x + left, Math.max(8, (share(to, 0, most) - share(from, 0, most)) * w));
        write(areas, name, x + left + 4, y + down, w, { tall: 16 });
        down += 24;
      }
      band('tint', 28);
      down += 28 + gap;
      break;
    }
    case 'numberline': {
      band('ink', 2);
      if (p.interval) {
        const { min = 0, max = 1 } = p;
        const [lo, hi] = p.interval;
        const left = share(lo, min, max);
        band('signal', 6, x + left * w, (share(hi, min, max) - left) * w);
      }
      down += 32;
      rows((p.ticks ?? []).map(([at, name]) => [at + ' ' + (name ?? '')]));
      if (p.scrub) down += 40;
      break;
    }
    case 'distribution': {
      // Use the same bins and quartiles as the drawing. A sample can move
      // inside one bin without changing the amount of paint on the page.
      const item = p as DistributionItem;
      if (item.kind === 'box') {
        const { min, max, q1, q3 } = box(item);
        const left = share(q1, min, max);
        band('signal', 32, x + left * w, (share(q3, min, max) - left) * w);
        down += 104;
      } else {
        const bins = histogram(item);
        const peak = Math.max(...bins.map(({ count }) => count));
        // Ranges at the left, counts at the right, adjacent bars between.
        const chars = Math.max(...bins.map(({ low, high }) => low.length + high.length + 7));
        const left = Math.min(w * 0.46, chars * 7) + 24;
        down += 36;
        for (const { count } of bins) {
          band('signal', 26, x + left, ((w - left - 48) * count) / peak);
          down += 26;
        }
      }
      break;
    }
    case 'strip': {
      const fractions = p.fractions ?? [];
      const wholes = Math.max(1, ...fractions.map(([, n, d]) => Math.ceil(n / d)));
      for (const [name, n, d] of fractions) {
        rows([[name + ' ' + n + '/' + d]]);
        band('signal', 26, x, (w * n) / (d * wholes));
        down += 26 + gap;
      }
      break;
    }
    case 'player':
      // Its buttons and its track, and what the step says.
      band('tint', 40);
      down += 40 + gap;
      rows([[p.captions?.[p.step ?? 0] ?? '']]);
      break;
  }
  return down;
}
/** What has an edge or a color of its own around its words. */
const boxed = ['box', 'input', 'select', 'choice', 'note', 'badge', 'details'];
/** How wide an item is with its words on one line, or on as many as they allow. */
function asks(items: ViewItem[], i: number, whole: boolean): number {
  const p = items[i];
  const { tag, columns = 1 } = p;
  const caption = emptyBoxLabel(items, i);
  const long = (caption ? [caption] : wordsOf(p)).map((text, n) => {
    const each =
      (solid.test(text) ? 16 : 8) * (p.size === 'large' || n ? 1.7 : 1);
    const parts = whole ? [text] : text.split(/\s/);
    return each * Math.max(...parts.map((part) => part.length));
  });
  const inner = within(items, i).map((j) => asks(items, j, whole));
  const sum = (all: number[]) => all.reduce((a, b) => a + b + gap, -gap);
  const most = Math.max(whole ? sum(long) : 0, ...long, ...inner);
  if (tag === 'row') return whole ? Math.max(0, sum(inner)) : most;
  if (tag === 'grid') return whole ? columns * (most + gap) : most;
  if (tag === 'svg' || drawn.includes(tag)) return whole ? 300 : 0;
  if (tag === 'button') return most + 44;
  return boxed.includes(tag) ? most + 32 : most;
}
/** What takes a line of its own, and what shares the rest of one. */
const isWide = ({ tag }: ViewItem) =>
  ['svg', 'chart', 'table', 'details', ...drawn].includes(tag);
const grows = ({ tag, type }: ViewItem) =>
  ['box', 'select', 'choice', 'note', 'facts'].includes(tag) ||
  (tag === 'input' && type !== 'checkbox');
/**
 * How wide each part of a row gets, on this page or on any narrower one. A row
 * that has no room breaks, and the last card alone then has a line for itself.
 */
function shares(items: ViewItem[], inside: number[], w: number) {
  const parts = inside.map((j) => items[j]);
  const asked = inside.map((j, n) => {
    if (isWide(parts[n])) return w;
    const least = parts[n].tag === 'box' ? 84 : 128;
    return Math.min(
      w,
      grows(parts[n])
        ? Math.max(least, asks(items, j, false))
        : asks(items, j, true)
    );
  });
  const widest = [...asked];
  let before = -gap;
  for (const first of parts.keys()) {
    before += gap + asked[first];
    // Where it begins a line, it had no room behind all that is before it.
    const most = first ? Math.min(w, before) : w;
    const flexible: number[] = [];
    let used = -gap;
    for (let last = first; last < parts.length; last++) {
      used += gap + asked[last];
      if (used > w) break;
      if (grows(parts[last])) flexible.push(last);
      const next = used + gap + (asked[last + 1] ?? Infinity);
      const free = (Math.min(most, next) - used) / flexible.length;
      for (const n of flexible)
        widest[n] = Math.max(widest[n], asked[n] + free);
    }
  }
  return widest;
}
const isPlain = (p: ViewItem) => p.tag === 'button' && p.pressed === undefined;
/** The color behind an item, as the style sheet has it. */
function behind(p: ViewItem, quiet: boolean) {
  if (p.tag === 'box' && p.fill) return p.disabled ? p.fill + ' off' : p.fill;
  if (p.disabled) return p.pressed ? 'muted' : 'paper';
  if (p.tag === 'button')
    return p.pressed || (p.pressed === undefined && !quiet) ? 'signal' : 'tint';
  if (['box', 'input', 'select', 'choice'].includes(p.tag))
    return p.pressed ? 'signal' : 'tint';
  // A callout has a breath of its tone, and a pill all of it.
  if (p.tag === 'note') return p.tone + ' note';
  if (p.tag === 'badge') return p.tone;
  return undefined;
}

/** Put an item and what is in it on the page. Returns how high it is. */
function lay(
  areas: Area[],
  items: ViewItem[],
  i: number,
  x: number,
  y: number,
  w: number,
  quiet = false
): number {
  const p = items[i];
  const { tag, text = '', label = '' } = p;
  const words = wordsOf(p);
  const color = behind(p, quiet);
  const area = { x, y, w, h: 0, at: () => color };
  if (color) areas.push(area);
  const inner = Math.max(narrow, w - 32);
  switch (tag) {
    case 'text':
      return write(areas, text, x, y, w, {
        tall: p.size === 'large' ? 40 : 24,
        color: p.tone,
      });
    case 'metric': {
      // The value in the color of its tone, and the line under it.
      const high =
        write(areas, label, x, y + 40, w) +
        write(areas, text, x, y, w, { tall: 40, color: p.tone });
      return high + write(areas, p.detail ?? '', x, y + high, w, { color: 'muted' });
    }
    case 'note':
    case 'badge':
    case 'button':
    case 'input':
    case 'select':
    case 'choice': {
      const [first, second = ''] = words;
      const h = Math.max(24, write(areas, first, x + 16, y + 10, inner));
      const more = write(areas, second, x + 16, y + 10 + h, inner);
      return (area.h =
        20 + h + (tag === 'button' || tag === 'badge' ? 0 : Math.max(24, more)));
    }
    case 'facts': {
      const top = write(areas, label, x, y, w);
      const each = w / 2;
      let down = top;
      for (const row of rowsOf(p))
        down +=
          16 +
          Math.max(
            24,
            ...row.map((cell, c) => write(areas, cell, x + c * each, y + down, each))
          );
      return down;
    }
    case 'chart':
      return plot(areas, p, x, y, w);
    case 'table': {
      const { head = [], tones = [] } = p;
      const rows = rowsOf(p);
      const marks = rowMarks(p);
      const each = Math.max(narrow, w / (head.length || 2));
      let down = 0;
      [head, ...rows].forEach((row, at) => {
        // A row that is pointed out has a color behind it, under its words.
        const back = { x, y: y + down, w, h: 0, at: () => 'mark row' };
        if (marks.includes(at - 1)) areas.push(back);
        back.h =
          16 +
          Math.max(
            24,
            ...row.map((cell, c) =>
              write(areas, cell, x + c * each, y + down, each, {
                color: tones.find(([r, k]) => r === at - 1 && k === c)?.[2],
              })
            )
          );
        down += back.h;
      });
      return down;
    }
    case 'code':
    case 'tokens':
    case 'plot':
    case 'graph':
    case 'sequence':
    case 'meter':
    case 'timeline':
    case 'formula':
    case 'steps':
    case 'map':
    case 'cells':
    case 'compass':
    case 'vectors':
    case 'runway':
    case 'numberline':
    case 'strip':
    case 'distribution':
    case 'player':
      return part(areas, p, x, y, w);
    case 'svg': {
      const end = items.findIndex((q, j) => j > i && q.depth <= p.depth);
      return draw(areas, items.slice(i, end < 0 ? undefined : end), x, y, w);
    }
  }
  const pad = tag === 'box' || tag === 'details' ? 16 : 0;
  const room = pad ? inner : w;
  const inside = within(items, i);
  let down = pad;
  // Count details as open, and the label of a card only when it is visible.
  if (tag === 'details' || emptyBoxLabel(items, i))
    down += write(areas, label, x + pad, y + down, room) + gap;
  if (tag !== 'row' && tag !== 'grid') {
    for (const j of inside)
      down += lay(areas, items, j, x + pad, y + down, room) + gap;
    return (area.h = Math.max(pad && 52, down + pad - gap));
  }
  const widths =
    tag === 'row'
      ? shares(items, inside, w)
      : inside.map(() => w / (p.columns ?? 1) - gap);
  const plain = inside.filter((j) => isPlain(items[j]));
  const equal =
    plain.length > 2 || inside.some((j) => items[j].pressed !== undefined);
  const cells = inside.map((j, n) => {
    const own: Area[] = [];
    const width = Math.max(narrow, widths[n]);
    const quiet = tag === 'row' && (equal || (isPlain(items[j]) && j !== plain[0]));
    const h = lay(own, items, j, 0, 0, width, quiet);
    return { own, width, h, filled: ['box', 'button'].includes(items[j].tag) };
  });
  // Beside a tile all are as high as the highest, on a wide page all of them.
  const tiles = inside.some((j) => items[j].tag === 'box' && items[j].press);
  const high = Math.max(0, ...cells.map(({ h }) => h));
  while (cells.length) {
    let across = 0;
    const line = [];
    while (cells.length && (!across || across + cells[0].width <= w + 1)) {
      const cell = cells.shift() as typeof cells[number];
      line.push({ ...cell, left: across });
      across += cell.width + gap;
    }
    const tall =
      tag === 'row' && tiles ? high : Math.max(...line.map(({ h }) => h));
    for (const { own, left, h, filled } of line) {
      const fits = filled && (tiles || tag === 'grid');
      if (fits && own[0]) own[0].h = tall;
      const lower = fits ? 0 : (tall - h) / 2;
      for (const one of own) {
        one.x += x + left;
        one.y += y + down + lower;
        areas.push(one);
      }
    }
    down += tall + gap;
  }
  return Math.max(0, down - gap);
}

/** What a node looks like, as an item of a view. */
function itemsOf(node: AnswerUiNode): ViewItem[] {
  const item = (tag: ViewItem['tag'], more: Partial<ViewItem>) => [
    { tag, depth: 0, ...more },
  ];
  switch (node.type) {
    case 'view':
      return node.items;
    case 'button':
      return item('button', { text: node.label, disabled: node.disabled });
    case 'chart':
      return item('chart', {
        kind: node.kind,
        label: node.title,
        unit: node.unit,
        labels: node.points.map(([name]) => name),
        series: [['', node.points.map(([, value]) => value)]],
      });
    case 'metric':
      return item('metric', { label: node.label, text: node.value });
    case 'table':
      return item('table', { rows: node.rows });
    case 'text':
      return item('text', { text: node.value });
    case 'slider':
    case 'select':
    case 'toggle':
      return item('input', { label: node.label });
    default:
      return [];
  }
}

/** The color at each point, and that of the letters there. */
interface Picture {
  readonly colors: string[];
  readonly words: Map<number, string>;
}
const empty: Picture = { colors: [], words: new Map() };
const page = 'page';
const line = wide / size;
/** Somewhere in its square, or a pattern as fine as the grid could hide. */
const spot = (at: number, by: number) => ((at * by) % 1) * size;

function picture({ nodes }: Frame): Picture {
  const areas: Area[] = [];
  let down = 0;
  for (const node of nodes) {
    const items = itemsOf(node);
    if (items.length) down += lay(areas, items, 0, 0, down, wide) + gap;
  }
  const colors = Array<string>(Math.ceil(down / size) * line).fill(page);
  const words = new Map<number, string>();
  for (const { x, y, w, h, at } of areas)
    for (let r = Math.max(0, Math.floor(y / size)); r * size < y + h; r++)
      for (let c = Math.max(0, Math.floor(x / size)); c * size < x + w; c++) {
        const k = r * line + c;
        const px = c * size + spot(k, 0.7548776662) - x;
        const py = r * size + spot(k, 0.569840291) - y;
        if (c >= line || k >= colors.length) break;
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const color = at(px, py);
        if (color?.startsWith(letters)) words.set(k, color.slice(letters.length));
        else if (color) {
          colors[k] = color;
          words.delete(k);
        }
      }
  return { colors, words };
}

/**
 * The page moves a shape to its next place, and passes over what is between.
 * These are the frames in between that would show it.
 */
function between(before: Frame, after: Frame): Frame[] {
  let far = 0;
  const moved = after.nodes.map((node, n) => {
    const old = before.nodes[n];
    if (node === old || node.type !== 'view' || old?.type !== 'view')
      return undefined;
    const from = new Map<number, ViewItem>();
    const groups = [groupsOf(old.items), groupsOf(node.items)];
    const drawings = old.items.flatMap((p, i) => (p.tag === 'svg' ? [i] : []));
    node.items.forEach((p, at) => {
      if (p.tag !== 'svg') return;
      const was = drawings.shift();
      if (was === undefined || makeup(old.items, was) !== makeup(node.items, at))
        return;
      for (let j = 1; node.items[at + j]?.depth > p.depth; j++) {
        const [a, b] = [old.items[was + j], node.items[at + j]];
        from.set(at + j, a);
        if (b.tag === 'text') continue;
        const [one, two] = [
          boxIn(groups[0][was + j], reach(cornered(a))),
          boxIn(groups[1][at + j], reach(cornered(b))),
        ];
        for (const [e, edge] of one.entries())
          far = Math.max(far, Math.abs(edge - two[e]) * scaleOf(p));
      }
    });
    return from;
  });
  const steps = Math.min(6, Math.floor(far / (2 * size)));
  return Array.from({ length: steps }, (_, step) => {
    const share = (step + 1) / (steps + 1);
    const mix = <T>(a: T, b: T): T => {
      if (typeof a === 'number' && typeof b === 'number')
        return (a + (b - a) * share) as T;
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
        return b;
      return b.map((v, i) => mix(a[i], v)) as T;
    };
    return {
      revision: after.revision,
      nodes: after.nodes.map((node, n) => {
        const from = moved[n];
        if (node.type !== 'view' || !from) return node;
        const items = node.items.map((p, i) => {
          const old = from.get(i) as Record<string, unknown> | undefined;
          if (!old) return p;
          return Object.fromEntries(
            Object.entries(p).map(([key, value]) => [key, mix(old[key], value)])
          ) as ViewItem;
        });
        return { type: 'view', items };
      }),
    };
  });
}

/** How one thing at a point went up and down. */
interface Track {
  readonly low: number;
  readonly high: number;
  /** The way of the last turn, where one can tell. */
  readonly up?: boolean;
  /** When it turned in the last second, and at least the few last times. */
  readonly turns: readonly number[];
}
/** Lightness, redness and letters. A flash is one of a kind. */
type Point = readonly Track[];

/** A turn is a tenth of all the light there is, unless both ends are bright. */
const least = 0.1;
const bright = 0.8;
/** From 0 to 1, or nothing for a color of the theme. */
function lightOf(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return NaN;
  const [r, g, b] = linear(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** A strong red counts by itself, in steps of 20 of 320. */
function redOf(color: string) {
  if (!Number.isFinite(lightOf(color))) return 0;
  const [r, g, b] = linear(color);
  return r > 0 && r / (r + g + b) >= 0.8 ? ((r - g - b) * 320 * least) / 20 : 0;
}
/** Where there are none, one sees what is behind them. */
const lightOfWords = (color?: string) => (color ? lightOf(color) : 2);
const still = (value: number): Track => ({ low: value, high: value, turns: [] });
function turn(track: Track, value: number, now: number, top = Infinity): Track {
  const { low, high, up, turns } = track;
  const known = !Number.isNaN(low + value);
  const rises = known && up !== true && value - low >= least && low < top;
  const falls = known && up !== false && high - value >= least && value < top;
  if (known && value >= low && value <= high && !rises && !falls) return track;
  if (known && !rises && !falls)
    return { ...track, low: Math.min(low, value), high: Math.max(high, value) };
  const at = Math.max(now, turns.at(-1) ?? now);
  const old = turns.filter((t, i) => t > at - second || i >= turns.length - most);
  return {
    low: value,
    high: value,
    up: known ? rises : undefined,
    turns: [...old, at],
  };
}

type Points = ReadonlyMap<number, Point>;
const differ = (a: Picture, b: Picture, k: number) =>
  (a.colors[k] ?? page) !== (b.colors[k] ?? page) ||
  a.words.get(k) !== b.words.get(k);
/** A point of `from` that turned to what it is in `to`. */
function follow(
  point: Point | undefined,
  from: Picture,
  to: Picture,
  k: number,
  now: number
): Point {
  const [a, b] = [from.colors[k] ?? page, to.colors[k] ?? page];
  const [said, says] = [from.words.get(k), to.words.get(k)];
  const [light, red, words] = point ?? [
    still(lightOf(a)),
    still(redOf(a)),
    still(lightOfWords(said)),
  ];
  return [
    a === b ? light : turn(light, lightOf(b), now, bright),
    a === b ? red : turn(red, redOf(b), now),
    said === says ? words : turn(words, lightOfWords(says), now),
  ];
}

/** When a point that turned too often may turn once more. */
const freeAt = ({ turns }: Track) =>
  turns.length > most ? turns[turns.length - most - 1] + second : 0;
/**
 * When a point flashes, as the times it begins and ends. Where a ball passes,
 * a point is dark for a moment and then light for long: that flash is only the
 * moment, or the whole way of a small ball would be one large flash.
 */
function flashes({ turns }: Track) {
  const long = turns.slice(1).map((at, i) => at - turns[i]);
  // Half of them are the short ones, if there are any.
  const short = 2 * [...long].sort((a, b) => a - b)[(long.length >> 1) - 1];
  const times: number[] = [];
  long.forEach((ms, i) => {
    if (ms > short) return;
    const from = Math.max(turns[i], times.at(-1) ?? 0);
    // One goes on where the last one ended.
    if (from === times.at(-1)) times.pop();
    else times.push(from);
    times.push(Math.max(turns[i + 1], from + 1));
  });
  return times;
}
/** How long until no large area of these points turned too often. */
function busy(over: Track[], now: number) {
  if (over.length < enough) return 0;
  over.sort((a, b) => freeAt(a) - freeAt(b));
  const all = over.map(flashes);
  /** Whether a large area flashes at one time, without the first few points. */
  function crowded(first: number) {
    const steps = new Map<number, number>();
    for (let n = first; n < all.length; n++)
      all[n].forEach((at, i) =>
        steps.set(at, (steps.get(at) ?? 0) + (i % 2 ? -1 : 1))
      );
    let here = 0;
    return [...steps]
      .sort(([a], [b]) => a - b)
      .some(([, by]) => (here += by) >= enough);
  }
  if (!crowded(0)) return 0;
  let [low, high] = [1, over.length - Math.ceil(enough) + 1];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (crowded(middle)) low = middle + 1;
    else high = middle;
  }
  return Math.max(1, Math.ceil(freeAt(over[low - 1]) - now));
}

/** Watches what one block shows, and how often large parts of it flash. */
export function createFlashGuard() {
  let shown: Frame | undefined;
  let shownAt = 0;
  /** Of `shown`. Most blocks have no clock and never need one. */
  let seen: Picture | undefined;
  /** All turns, and those that clocks made. */
  let points: Points = new Map();
  let ticks: Points = new Map();
  /** The last that a clock did, while the page does not show it. */
  let waiting: Frame | undefined;
  let ready: ReturnType<typeof look> | undefined;
  function look(frame: Frame, now: number, byClock: boolean) {
    const from = seen ?? (shown ? picture(shown) : empty);
    const seenNow = picture(frame);
    const next = {
      frame,
      seen: seenNow,
      points: new Map(points),
      ticks: new Map(ticks),
    };
    // The first frame is no change.
    if (!shown) return next;
    const ticked = byClock ? seenNow : waiting && picture(waiting);
    const steps = [...between(shown, frame).map(picture), seenNow];
    // As long as the page takes to move a shape.
    const span = Math.min(180, now - shownAt) / steps.length;
    // What does not move changes at once, and so may what does.
    const direct = new Set<number>();
    let last = from;
    for (const [i, step] of steps.entries()) {
      const count = Math.max(last.colors.length, step.colors.length);
      for (let k = 0; k < count; k++) {
        if (!differ(last, step, k)) continue;
        const first = !direct.has(k) && differ(from, seenNow, k);
        if (first) direct.add(k);
        const at = first ? now : now + i * span;
        next.points.set(k, follow(next.points.get(k), last, step, k, at));
        if (byClock || (ticked && differ(from, ticked, k)))
          next.ticks.set(k, follow(next.ticks.get(k), last, step, k, at));
      }
      last = step;
    }
    return next;
  }
  /** The points a clock made turn too often. */
  const wild = (now: number) =>
    [...ticks.values()].flatMap(
      (point) => point.find((track) => freeAt(track) > now) ?? []
    );
  return {
    /** How many milliseconds what a clock did has to wait, or none. */
    wait(frame: Frame) {
      const now = performance.now();
      waiting = frame;
      ready = look(frame, now, true);
      let fresh = false;
      const over: Track[] = [];
      for (const [k, point] of ready.points) {
        const [old, own] = [points.get(k), ready.ticks.get(k)];
        const found = point.filter((track, i) => {
          if (freeAt(track) <= now) return false;
          const turned = track.turns !== old?.[i].turns;
          fresh ||= turned;
          // What only a person did there does not stop a clock elsewhere.
          return turned || (!!own && freeAt(own[i]) > now);
        });
        if (found.length)
          over.push(found.reduce((a, b) => (freeAt(b) > freeAt(a) ? b : a)));
      }
      return fresh ? busy(over, now) : 0;
    },
    /**
     * The page shows this frame now. Returns for how long clocks must not
     * step. A person's own frame shows what a clock did too, so without this
     * each press or move would let one more of its steps through. What the
     * person changes stops no clock.
     */
    show(frame: Frame, byClock: boolean, clocks = byClock) {
      const now = performance.now();
      const recent = [...points.values()].some((point) =>
        point.some(({ turns }) => (turns.at(-1) ?? -Infinity) > now - second)
      );
      if (clocks || recent) {
        const next =
          byClock && ready?.frame === frame ? ready : look(frame, now, byClock);
        ({ seen, points, ticks } = next);
      } else {
        seen = undefined;
        points = ticks = new Map();
      }
      shown = frame;
      shownAt = now;
      waiting = ready = undefined;
      return busy(wild(now), now);
    },
  };
}
