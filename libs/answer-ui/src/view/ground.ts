import type { Paint, ViewItem } from '../api.js';
import { paintName, usedColor, usedOn, wordsOn } from './color.js';
import { groupsOf, grown, inGroup, outOf, type Group } from './group.js';
import { onNames } from './names.js';
import { arcPoints, readPath, stepPoints, type Step } from './path.js';

// What the words in a drawing lie on. Inside one filled shape they take the
// color that reads there and need no outline, which would only smear them. It
// is for words that cross an edge or a line.

type Point = readonly [x: number, y: number];
interface Shape {
  /** Where the item is in its view. */
  readonly at: number;
  /** Its outline in the drawing: one loop, or several with holes the other way round. */
  readonly loops: readonly (readonly Point[])[];
  /** What it is filled with. A line has none. */
  readonly fill?: Paint;
  /** How far its line reaches to either side, in the drawing. */
  readonly half: number;
  readonly box: readonly [left: number, top: number, right: number, bottom: number];
}
const turnOf = (n: number, parts: number) => (2 * Math.PI * n) / parts;
/** Part of an ellipse, as short lines. */
const bend = (cx: number, cy: number, rx: number, ry: number, from: number, parts: number, of: number) =>
  Array.from({ length: parts + 1 }, (_, n): Point => {
    const turn = turnOf(from + n, of);
    return [cx + rx * Math.cos(turn), cy + ry * Math.sin(turn)];
  });

function loopsOf(p: ViewItem): (readonly Point[])[] {
  const { x = 0, y = 0, width = 0, height = 0, cx = 0, cy = 0, r = 0, inner = 0 } = p;
  switch (p.tag) {
    case 'rect': {
      const round = Math.min(p.rx ?? 0, width / 2, height / 2);
      if (!round) return [[[x, y], [x + width, y], [x + width, y + height], [x, y + height]]];
      const [left, right, top, bottom] = [x + round, x + width - round, y + round, y + height - round];
      return [
        [[right, bottom], [left, bottom], [left, top], [right, top]].flatMap(([mx, my], n) =>
          bend(mx, my, round, round, n * 3, 3, 12)
        ),
      ];
    }
    case 'circle':
      return [bend(cx, cy, r, r, 0, 24, 24)];
    case 'ellipse':
      return [bend(cx, cy, p.rx ?? 0, p.ry ?? 0, 0, 24, 24)];
    case 'sector': {
      const outer = arcPoints(p);
      const hole = arcPoints({ ...p, r: inner }).reverse();
      // All of the way round there are no sides. Between them is a seam nobody sees.
      return (p.to ?? 0) - ((p.from as number) ?? 0) >= 360 - 1e-6
        ? inner
          ? [outer, hole]
          : [outer]
        : [[...outer, ...(inner ? hole : [[cx, cy] as const])]];
    }
    case 'arc':
      return [arcPoints(p)];
    case 'line':
      return [[[p.x1 ?? 0, p.y1 ?? 0], [p.x2 ?? 0, p.y2 ?? 0]]];
    case 'path': {
      const parts: Step[][] = [];
      for (const step of readPath(p.d ?? '') ?? [])
        if (step[0] === 'M') parts.push([step]);
        else parts.at(-1)?.push(step);
      return parts.map(stepPoints);
    }
    default:
      return p.points ? [p.points] : [];
  }
}

/**
 * How long the dashes of a shape are. A browser draws each of them, also those
 * nobody can see, so a long line of tiny ones holds the picture up for seconds.
 * No shape has more than two thousand: past that they are longer.
 */
export function dashOf(p: ViewItem) {
  if (!p.dash) return undefined;
  const open = ['line', 'arc', 'polyline', 'path'].includes(p.tag);
  let length = 0;
  for (const loop of loopsOf(p))
    loop.forEach(([x, y], i) => {
      if (!i && open) return;
      const [fromX, fromY] = loop[(i || loop.length) - 1];
      length += Math.hypot(x - fromX, y - fromY);
    });
  // A gap is shorter than its dash, so the line still reads as one.
  const dash = Math.max(p.dash, length / 2000 / 1.75);
  return dash + ' ' + dash * 0.75;
}

function shapeOf(p: ViewItem, at: number, group: Group): Shape {
  const loops = loopsOf(p).map((loop) => loop.map(([x, y]) => inGroup(group, x, y)));
  // As the page draws it: a path with a line around it has a fill only if it says so.
  const line = ['line', 'arc', 'polyline'].includes(p.tag);
  const fill = line ? undefined : p.tag === 'path' && p.stroke ? p.fill : p.fill ?? p.tone ?? 'ink';
  const half = p.stroke || line ? ((p.strokeWidth ?? 1) / 2) * grown(group) : 0;
  const all = loops.flat();
  const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
  return {
    at,
    loops,
    fill,
    half,
    box: [Math.min(...xs) - half, Math.min(...ys) - half, Math.max(...xs) + half, Math.max(...ys) + half],
  };
}

type Box = readonly [left: number, top: number, right: number, bottom: number];
/** Whether a line from one place to another touches a box. */
function touches([ax, ay]: Point, [bx, by]: Point, [left, top, right, bottom]: Box) {
  let [from, to] = [0, 1];
  for (const [a, d, low, high] of [
    [ax, bx - ax, left, right],
    [ay, by - ay, top, bottom],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (a < low || a > high) return false;
      continue;
    }
    const [one, two] = [(low - a) / d, (high - a) / d];
    from = Math.max(from, Math.min(one, two));
    to = Math.min(to, Math.max(one, two));
  }
  return from <= to;
}
/** How often loops go round a place. Zero is outside. */
function rounds(loops: readonly (readonly Point[])[], x: number, y: number) {
  let n = 0;
  for (const loop of loops)
    loop.forEach(([ax, ay], i) => {
      const [bx, by] = loop[(i + 1) % loop.length];
      if (ay <= y === by <= y) return;
      if (ax + ((y - ay) / (by - ay)) * (bx - ax) > x) n += by > ay ? 1 : -1;
    });
  return n;
}

/** What words lie on, and what crosses them there. */
interface Ground {
  /** The fill of the shape all around them. */
  on?: Paint;
  /** A line runs through them. */
  line: boolean;
  /** So does the edge of a filled shape, or it is not sure what is behind them. */
  edge: boolean;
}
/** `wide` is how long the words are, and `font` how high their face is, in their own group. */
function groundOf(p: ViewItem, group: Group, wide: number, font: number, below: readonly (readonly [Shape, alpha: number])[]): Ground {
  const { x = 0, y = 0, text = '', anchor, rotate = 0 } = p;
  const left = anchor === 'start' ? 0 : anchor === 'end' ? -wide : -wide / 2;
  // As high as a capital, and as deep as a letter in them goes.
  const box: Box = [left + 0.5, -0.72 * font, left + wide - 0.5, (/[gjpqy,;()[\]{}|/@$]/.test(text) ? 0.2 : 0) * font];
  const turn = (-rotate * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  /** A place in the drawing, seen from the words: they begin at zero and are level. */
  const seen = ([px, py]: Point): Point => {
    const [gx, gy] = outOf(group, px, py);
    return [cos * (gx - x) - sin * (gy - y), sin * (gx - x) + cos * (gy - y)];
  };
  /** The middle of the words, in the drawing. */
  const [mx, my] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const inside = inGroup(group, x + cos * mx + sin * my, y - sin * mx + cos * my);
  const size = grown(group);
  const middle = inGroup(group, x, y);
  const far = (Math.max(Math.abs(box[0]), Math.abs(box[2])) + font) * size;
  const ground: Ground = { line: false, edge: false };
  for (const [shape, alpha] of below) {
    const [l, t, r, b] = shape.box;
    if (l > middle[0] + far || r < middle[0] - far || t > middle[1] + far || b < middle[1] - far) continue;
    const near = far + shape.half;
    const half = shape.half / size;
    const about: Box = [box[0] - half, box[1] - half, box[2] + half, box[3] + half];
    const crossed = shape.loops.some((loop) =>
      loop.some((to, i) => {
        // Only what is filled goes back to where it began.
        if (!i && !shape.fill) return false;
        const from = loop[(i || loop.length) - 1];
        // A path can have thousands of corners, and a drawing hundreds of words. Nearly all are far from each other.
        for (const k of [0, 1] as const)
          if (Math.min(from[k], to[k]) > middle[k] + near || Math.max(from[k], to[k]) < middle[k] - near) return false;
        return touches(seen(from), seen(to), about);
      })
    );
    if (crossed) {
      // A line as thick as they are high is as good as a shape.
      if (shape.fill || half * 2 > font * 0.6) ground.edge = true;
      else ground.line = true;
    } else if (shape.fill && rounds(shape.loops, ...inside)) {
      // A faint fill leaves the color behind it, and what reads there reads on
      // both. One in the color of the text itself comes close to that sooner.
      if (alpha >= 0.85) return { ...ground, on: shape.fill };
      if (alpha > (shape.fill === 'ink' ? 0.35 : 0.5)) ground.edge = true;
    }
  }
  return ground;
}

const own = (paint: Paint) => paintName(paint) === 'own';
interface Look {
  /** The color of the words, or none where the style sheet has it. */
  words?: string;
  /** That of their outline. */
  halo?: string;
  /** The color the answer asked for and the one behind it. The style sheet takes it instead of `words` if it can work out that it reads there. */
  asked?: string;
  behind?: string;
}
function looksOf(p: ViewItem, { on, line, edge }: Ground): Look {
  const tone = p.fill ?? p.tone ?? 'ink';
  // As outside a drawing, a color of the answer's own comes closer to that of the text.
  const near = `color-mix(in srgb, ${tone} 60%, ${usedColor('ink')})`;
  const pale = tone === 'paper' || tone === 'tint';
  if (!on) {
    // The page color would eat pale words that lie partly on a dark shape.
    if (edge)
      return own(tone) ? { halo: wordsOn(tone) } : { words: usedColor(tone), halo: usedColor(pale ? 'ink' : 'paper') };
    // Over a line, names in the color of the text have an outline of the page. Quieter ones have none.
    if (!own(tone)) return line ? {} : { words: usedColor(tone) };
    return { words: usedColor('ink'), asked: near, behind: usedColor('paper'), halo: line ? usedColor('paper') : undefined };
  }
  const quiet = on === 'paper' || on === 'tint';
  const halo = line || edge ? usedColor(on) : undefined;
  if (own(tone) && quiet) return { words: usedColor('ink'), asked: near, behind: usedColor(on), halo };
  // This pair is what the reader is to see.
  if (own(tone) && own(on)) return { words: tone, halo };
  // A tone that says something keeps its color on a color of the answer's own, such as red on a pale red.
  if (own(on) && tone !== 'ink') return { words: usedOn(on), asked: usedColor(tone), behind: on, halo };
  return { words: quiet && !pale && !own(tone) ? usedColor(tone) : usedOn(on), halo };
}

/** Color the words of one drawing, whose items begin at `start` and end before `end`. */
function lay(items: readonly ViewItem[], elements: readonly Element[], start: number, end: number) {
  const groups = groupsOf(items.slice(start, end));
  const svg = elements[start] as SVGSVGElement;
  const name = parseFloat(svg.style.getPropertyValue('--name')) || 12;
  /** The groups around each item, from the outermost. */
  const around: number[][] = [];
  const open: number[] = [];
  const shapes: Shape[] = [];
  const looks: [Element, Look][] = [];
  for (let i = start; i < end; i++) {
    const p = items[i];
    const group = groups[i - start];
    open.length = Math.max(0, p.depth - items[start].depth);
    around[i] = open.filter((at) => items[at].tag === 'g');
    open.push(i);
    if (i === start || p.tag === 'g') continue;
    if (p.tag !== 'text') {
      shapes.push(shapeOf(p, i, group));
      continue;
    }
    const el = elements[i] as SVGTextElement;
    const font = (name * (p.size === 'large' ? 1.35 : p.size === 'small' ? 0.875 : 1)) / grown(group);
    // Only the page knows how long they are. Without one it is about this.
    const wide = () =>
      el.getComputedTextLength?.() || (p.text ?? '').length * font * (p.code ? 0.602 : p.weight ? 0.59 : 0.56);
    const seen = (at: number) =>
      around[at]
        .filter((g) => !around[i].includes(g))
        .reduce((alpha, g) => alpha * (items[g].opacity ?? 1), items[at].opacity ?? 1);
    // From the one right under them down.
    const below = shapes.map((shape) => [shape, seen(shape.at)] as const).filter(([, alpha]) => alpha > 0.05);
    looks.push([el, looksOf(p, below.length ? groundOf(p, group, wide(), font, below.reverse()) : { line: false, edge: false })]);
  }
  // All is measured by now, so the page works out its layout once.
  for (const [el, { words, halo, asked, behind }] of looks) {
    const { style } = el as SVGElement;
    el.toggleAttribute('data-on', !!words);
    el.toggleAttribute('data-asked', !!asked);
    for (const [key, value = ''] of [
      ['--words', words],
      ['--halo', halo],
      ['--asked', asked],
      ['--behind', behind],
    ] as const)
      if (style.getPropertyValue(key) !== value) style.setProperty(key, value);
  }
}

/** Give the words in every drawing of a view the color that reads where they lie, now and when their size changes. */
export function layWords(items: readonly ViewItem[], elements: readonly Element[]) {
  for (const [start, { tag, depth }] of items.entries()) {
    if (tag !== 'svg') continue;
    let end = start + 1;
    while (items[end]?.depth > depth) end++;
    if (!items.slice(start, end).some((p) => p.tag === 'text')) {
      onNames.delete(elements[start]);
      continue;
    }
    const draw = () => lay(items, elements, start, end);
    onNames.set(elements[start], draw);
    draw();
  }
}
