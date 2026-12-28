import * as z from 'zod';
import { jsLiteral } from './js-literal';
// The input encodings live with the renderer that sends them.
import {
  bound,
  fine,
  chartBound,
  chartValue,
  grain,
  itemsMost,
  stepBase,
  wholes,
  phases,
  pointerBase,
  side,
  slots,
  viewKeys,
  viewPosition,
  viewValue,
} from './view/codes';
import { day, isFit, longest, roomIn, unfit } from './view/text';
import { totalRuntime } from './total';
import { drawingOf } from './view/travel';
import { pathLimits, readPath } from './view/path';
import type { InputValue, ViewItem } from './api';
import {
  acceptsPartInput,
  partAttributes,
  partChecks,
  partItems,
  partTags,
} from './parts';
import { dateRuntime } from './parts/dates';
export {
  chartValue,
  viewChart,
  viewValue,
  viewChange,
  viewPosition,
  viewKeys,
  viewKey,
  viewPointer,
  isPointerMove,
} from './view/codes';

// Shared vocabulary for the compiler and the frame validator. The host
// receives a bounded preorder list, never executable code or markup.
const drag = ['onDrag', 'dragX', 'dragY', 'display'];
// How any shape can look, and a line that ends somewhere.
const look = ['dash', 'opacity'];
const ends = ['arrow', 'cap', ...look];
export const attributes: Record<string, readonly string[]> = {
  row: [],
  stack: [],
  box: ['label', 'fill', 'pressed', 'disabled', 'onPress'],
  grid: ['columns'],
  input: [
    'type',
    'label',
    'min',
    'max',
    'step',
    'value',
    'checked',
    'disabled',
    'display',
    'maxLength',
    'onChange',
    'onEnter',
  ],
  select: ['label', 'options', 'value', 'disabled', 'onChange'],
  option: ['value'],
  metric: ['label', 'value', 'tone', 'detail'],
  chart: [
    'kind',
    'label',
    'unit',
    'labels',
    'values',
    'series',
    'mark',
    'total',
    'min',
    'max',
    'step',
    'onChange',
    'onMark',
  ],
  table: ['label', 'columns', 'rows', 'rowKeys', 'mark', 'strong', 'onMark'],
  text: ['tone', 'size', 'x', 'y', 'fill', 'anchor', 'rotate', 'weight', 'code', 'opacity'],
  button: ['onPress', 'disabled', 'label', 'pressed'],
  polyline: ['points', 'stroke', 'strokeWidth', ...ends],
  polygon: ['points', 'fill', 'stroke', 'strokeWidth', ...look],
  svg: ['width', 'height', 'label', 'onPointer', 'onKey'],
  g: ['x', 'y', 'rotate', 'scale', 'cx', 'cy', 'opacity'],
  path: ['d', 'fill', 'stroke', 'strokeWidth', ...ends],
  arc: ['cx', 'cy', 'r', 'from', 'to', 'stroke', 'strokeWidth', ...ends],
  rect: [
    'x',
    'y',
    'width',
    'height',
    'rx',
    'fill',
    'stroke',
    'strokeWidth',
    'onPress',
    'label',
    'onPointer',
    'onKey',
    ...drag,
    ...look,
  ],
  circle: [
    'cx',
    'cy',
    'r',
    'fill',
    'stroke',
    'strokeWidth',
    'onPress',
    'label',
    'onPointer',
    'onKey',
    ...drag,
    ...look,
  ],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'fill', 'stroke', 'strokeWidth', ...look],
  sector: [
    'cx',
    'cy',
    'r',
    'inner',
    'from',
    'to',
    'fill',
    'stroke',
    'strokeWidth',
    'onPress',
    'label',
    ...look,
  ],
  line: ['x1', 'y1', 'x2', 'y2', 'stroke', 'strokeWidth', ...ends],
  note: ['tone', 'label'],
  badge: ['tone'],
  facts: ['label', 'rows'],
  details: ['label', 'open'],
  choice: ['label', 'options', 'value', 'disabled', 'onChange'],
  // The tags with a file of their own in `parts/`. Each list has the names of
  // its habits too, which the guest reads as the prop they stand for.
  ...partAttributes,
};
// Other names a model gives a prop out of habit. The compiler writes the prop
// itself, so the guest and the host know one name for each.
const toned = { type: 'tone', kind: 'tone', variant: 'tone', level: 'tone' };
export const renames: Record<string, Record<string, string>> = {
  note: { ...toned, title: 'label' },
  badge: toned,
  facts: { items: 'rows', data: 'rows', pairs: 'rows' },
  details: { summary: 'label', title: 'label' },
  text: { mono: 'code' },
  metric: {
    ...{ status: 'tone', state: 'tone', color: 'tone' },
    ...{ caption: 'detail', note: 'detail', hint: 'detail', sub: 'detail' },
    ...{ subtitle: 'detail', description: 'detail', delta: 'detail' },
  },
  table: {
    ...{ highlight: 'mark', highlights: 'mark', selected: 'mark' },
    ...{ active: 'mark', onSelect: 'onMark' },
    ...{ bold: 'strong', emphasis: 'strong' },
  },
};
const travels = z
  .tuple([z.number(), z.number()])
  .refine(([low, high]) => low <= high);
// A theme color by name, or the real color of a thing.
const tones = ['good', 'warn', 'bad', 'info'] as const;
const themed = ['ink', 'muted', 'signal', 'tint', 'paper', ...tones] as const;
const outlineShapes = ['rect', 'circle', 'ellipse'];
const paint = z.union([
  z.enum(themed),
  z.templateLiteral(['#', z.string().regex(/^[0-9a-f]{6}$/)]),
]);
const coord = z.number().min(-4096).max(4096);
const length = z.number().min(0).max(4096);
const limit = `an input holds amounts up to ${bound.toLocaleString(
  'en-US'
)} either way, so use a larger unit, such as millions`;
const amount = z.number().min(-bound, limit).max(bound, limit);
const name = z.string().trim().min(1).max(120);
// A cell wraps, and so does the line under a metric. The guest cuts what is longer.
const cell = z.string().max(600);
const line = z.string().trim().min(1).max(240);

const plain = z.strictObject({
  tag: z.enum([
    'grid',
    'input',
    'select',
    'metric',
    'chart',
    'table',
    'polygon',
    'polyline',
    'stack',
    'row',
    'box',
    'button',
    'text',
    'svg',
    'g',
    'path',
    'arc',
    'rect',
    'circle',
    'ellipse',
    'sector',
    'line',
    'note',
    'badge',
    'facts',
    'details',
    'choice',
  ]),
  depth: z.int().min(0).max(8),
  text: z.string().max(longest).optional(),
  maxLength: z.int().min(1).max(longest).optional(),
  enter: z.literal(true).optional(),
  heard: z.int().min(0).optional(),
  label: name.optional(),
  press: z.literal(true).optional(),
  pointer: z.literal(true).optional(),
  keyboard: z.literal(true).optional(),
  drag: z.literal(true).optional(),
  dragX: travels.optional(),
  dragY: travels.optional(),
  pressed: z.boolean().optional(),
  change: z.literal(true).optional(),
  columns: z.int().min(1).max(12).optional(),
  points: z
    .array(z.tuple([coord, coord]))
    .min(2)
    .max(128)
    .optional(),
  type: z.enum(['range', 'number', 'checkbox', 'text', 'time']).optional(),
  // First, because the limits widen to a value past them. It is the mistake.
  value: amount.optional(),
  min: amount.optional(),
  max: amount.optional(),
  step: z
    .number()
    .min(1 / grain)
    .max(2 * bound)
    .optional(),
  display: z.string().max(60).optional(),
  options: z.array(name).min(1).max(256).optional(),
  kind: z.enum(['bar', 'line']).optional(),
  unit: z.string().trim().max(64).optional(),
  labels: z.array(name).min(1).max(128).optional(),
  series: z
    .array(z.tuple([z.string().max(120), z.array(z.number().min(-1e100).max(1e100))]))
    .min(1)
    .max(4)
    .optional(),
  mark: z.int().min(0).max(127).optional(),
  scrub: z.literal(true).optional(),
  total: z.number().gt(0).max(chartBound).optional(),
  rowKeys: z.array(z.string().min(1).max(128).regex(/^[^\p{Cc}]+$/u)).max(64).optional(),
  head: z.array(cell).min(1).max(8).optional(),
  rows: z.array(z.array(cell).max(8)).max(64).optional(),
  // The rows of a table to point out, and the cells that say what they mean.
  marks: z.array(z.int().min(0).max(63)).min(1).max(64).optional(),
  tones: z
    .array(z.tuple([z.int().min(0).max(63), z.int().min(0).max(7), z.enum(tones)]))
    .min(1)
    .max(64)
    .optional(),
  // The columns of a table that stand out.
  strong: z.array(z.int().min(0).max(7)).min(1).max(8).optional(),
  detail: line.optional(),
  checked: z.boolean().optional(),
  disabled: z.boolean().optional(),
  open: z.literal(true).optional(),
  size: z.enum(['small', 'large']).optional(),
  tone: paint.optional(),
  fill: paint.optional(),
  outline: z.literal(true).optional(),
  stroke: paint.optional(),
  x: coord.optional(),
  y: coord.optional(),
  cx: coord.optional(),
  cy: coord.optional(),
  x1: coord.optional(),
  x2: coord.optional(),
  y1: coord.optional(),
  y2: coord.optional(),
  width: length.optional(),
  height: length.optional(),
  rx: length.optional(),
  ry: length.optional(),
  r: length.optional(),
  inner: length.optional(),
  d: z.string().max(pathLimits.length).optional(),
  rotate: z.number().min(-360).max(360).optional(),
  scale: z.number().gt(0).max(100).optional(),
  opacity: z.number().min(0).max(1).optional(),
  arrow: z.enum(['start', 'end', 'both']).optional(),
  dash: z.number().gt(0).max(4096).optional(),
  cap: z.literal('round').optional(),
  anchor: z.enum(['start', 'middle', 'end']).optional(),
  weight: z.literal('bold').optional(),
  code: z.literal(true).optional(),
  from: z.number().min(0).max(360).optional(),
  // An arc may go back from where it starts.
  to: z.number().min(-360).max(720).optional(),
  strokeWidth: length.max(16).optional(),
});
type Plain = z.infer<typeof plain>;
type Fits<A extends B, B> = A;
/** What a frame holds is what the page is given to draw. */
export type PlainItem = Fits<Plain, ViewItem>;
/**
 * One item: any of the tags above, or a tag with a file of its own, which has
 * its own fields and no other. A name such as `mark` or `lines` can have
 * another form there, so each tag is checked against its own.
 */
const item = z.discriminatedUnion('tag', [
  plain,
  ...partItems,
]) as unknown as z.ZodType<ViewItem>;
type Item = ViewItem;
const isPart = (tag: string) => Object.hasOwn(partChecks, tag);
function inRange(p: Item, value: number) {
  return (
    p.min !== undefined &&
    p.max !== undefined &&
    p.min <= p.max &&
    value >= p.min &&
    value <= p.max
  );
}
export function acceptsViewInput(items: Item[], code: InputValue) {
  const index = viewPosition(code);
  const p = items[index];
  if (!p || p.disabled) return false;
  if (isPart(p.tag)) return acceptsPartInput(p, code);
  if (typeof code !== 'number') {
    if (!Number.isInteger(code.item)) return false;
    if (code.enter) return !!p.enter;
    const { text } = code;
    return (
      p.type === 'text' &&
      typeof text === 'string' &&
      text.length <= roomIn(p) &&
      isFit(text)
    );
  }
  if (code > 0) {
    const payload = Math.floor((code - 1) / itemsMost);
    if (!payload) return !!p.press;
    if (payload < pointerBase) return !!p.keyboard || !!p.drag;
    if (!p.pointer && !p.drag) return false;
    const point = Math.floor((payload - pointerBase) / phases.length);
    const svg = drawingOf(items, index);
    return (
      svg.tag === 'svg' &&
      point % side <= (svg.width ?? 0) &&
      Math.floor(point / side) <= (svg.height ?? 0)
    );
  }
  if (p.scrub) {
    const [at, mark] = chartValue(code);
    const places = (p.tag === 'table' ? p.rows : p.labels)?.length ?? 0;
    return !at && Number.isInteger(mark) && mark >= 0 && mark < places;
  }
  if (!p.change || p.type === 'text') return false;
  const [at, value] =
    p.tag === 'chart' ? chartValue(code) : [0, viewValue(code)];
  if (at >= (p.labels?.length ?? 1)) return false;
  if (p.type === 'checkbox') return value === 0 || value === 1;
  if (p.type === 'time') return Number.isInteger(value) && inRange(p, value);
  if (p.tag === 'select' || p.tag === 'choice')
    return Number.isInteger(value) && value >= 0 && value < (p.options?.length ?? 0);
  // A person moves in steps. A value the model computed need not be on one.
  const steps = (value - stepBase(p.min)) / (p.step ?? 1);
  return (
    inRange(p, value) &&
    // Steps such as a third are carried to the nearest thousandth.
    (value === p.max ||
      // Past what travels in thousandths a value is the nearest whole one.
      Math.abs(steps - Math.round(steps)) * (p.step ?? 1) <=
        (Math.abs(value) > fine ? 0.5 : 1 / grain))
  );
}
const shapes = [
  'g',
  'path',
  'arc',
  'rect',
  'circle',
  'ellipse',
  'sector',
  'line',
  'polyline',
  'polygon',
];
const eventProps: Record<string, string> = {
  press: 'onPress',
  change: 'onChange',
  enter: 'onEnter',
  pointer: 'onPointer',
  keyboard: 'onKey',
  drag: 'onDrag',
  head: 'columns',
  scrub: 'onMark',
  marks: 'mark',
  tones: 'rows',
};
/**
 * These can be wider than the column and then scroll in a box of their own
 * that takes the keyboard, and a listing has a button. None of that can be
 * inside another button.
 */
const scrolled = ['lineage', 'equation', 'traces', 'edits', 'regions', 'slice', 'counterexample', 'balance', 'unicode', 'motion', 'code', 'plot', 'graph', 'sequence', 'formula'];
/** What a card that is one button cannot hold. */
const held = (p: Item) =>
  p.press ||
  p.change ||
  p.pointer ||
  p.keyboard ||
  p.drag ||
  p.scrub ||
  ['chart', 'table', 'details', ...scrolled].includes(p.tag);
/** Whether a person can give it a value. A text travels beside the code, not in it. */
const sendsValue = (p: Item) =>
  isPart(p.tag)
    ? !!(p.press || p.change || p.scrub || p.drag)
    : !!p.scrub || (!!p.change && p.type !== 'text');
/** The tags that hold others, and those whose children are their words. */
const holders = ['stack', 'row', 'box', 'grid', 'svg', 'details', 'g'];
const worded = ['text', 'button', 'metric', 'note', 'badge'];
const toneOf = (p: Item) => tones.some((tone) => tone === p.tone);
/** A time of day: whole minutes after midnight, between limits that are too. */
const timed = ({ value = -1, min = -1, max = day, step = 1, ...p }: Item) =>
  [value, min, max, step].every(Number.isInteger) &&
  0 <= min &&
  min <= value &&
  value <= max &&
  max < day &&
  [p.checked, p.display].every((v) => v === undefined);
/** Places in a table, each inside it and after the one before: rows, or cells row by row. */
const ordered = (places: readonly number[][], most: readonly number[]) =>
  places.every(
    ([a, b = 0], k) =>
      a < most[0] &&
      b < (most[1] ?? 1) &&
      (!k || a > places[k - 1][0] || (a === places[k - 1][0] && b > (places[k - 1][1] ?? 0)))
  );
/** One of the choices of a select, or minus one for none. */
function chosen(p: Item) {
  const { options, value } = p;
  return (
    !!p.label &&
    !!p.change &&
    !!options &&
    value !== undefined &&
    Number.isInteger(value) &&
    value >= -1 &&
    value < options.length
  );
}
/**
 * What a tag must hold, beyond the form of each field. A tag with a file of
 * its own in `view/` has its entry here.
 */
const sound: Record<string, (p: Item) => boolean> = {
  note: (p) => toneOf(p) && !!p.text?.trim(),
  badge: (p) => toneOf(p) && !!p.text?.trim() && p.text.length <= 80,
  facts: ({ rows }) =>
    !!rows && rows.length <= 32 && rows.every((row) => row.length === 2),
  details: (p) => !!p.label,
  choice: chosen,
  metric: (p) => p.tone === undefined || toneOf(p),
};
export const view = z.strictObject({
  type: z.literal('view'),
  items: z
    .array(item)
    .min(1)
    .max(itemsMost, `one child of the stack draws at most ${itemsMost} things`)
    .refine((items) => {
      const parents: string[] = [];
      for (const [i, raw] of items.entries()) {
        const { depth, tag } = raw;
        if (depth > parents.length || (i > 0 && depth === 0)) return false;
        parents.length = depth;
        const parent = parents.at(-1);
        if (parent && !holders.includes(parent)) return false;
        const drawing = parent === 'svg' || parent === 'g';
        if (
          drawing
            ? !shapes.includes(tag) && tag !== 'text'
            : shapes.includes(tag)
        )
          return false;
        parents.push(tag);
        // Only the first items have room for a value in the code they send.
        if (i >= slots && sendsValue(raw)) return false;
        // Its own fields have their form. This is what a form cannot say.
        if (isPart(tag)) {
          if (partChecks[tag](raw) !== undefined) return false;
          continue;
        }
        const p = raw as Plain;
        // The pointer is in the coordinates of the drawing, not of a group.
        if ((p.pointer || p.drag) && parents.slice(0, -1).includes('g'))
          return false;
        for (const key of Object.keys(p)) {
          if (['tag', 'depth', 'text', 'heard'].includes(key)) continue;
          if (key === 'outline') {
            if (!outlineShapes.includes(tag) || !p.stroke || p.fill || p.strokeWidth === 0) return false;
            continue;
          }
          if (!attributes[tag].includes(eventProps[key] ?? key)) return false;
        }
        if (sound[tag] && !sound[tag](p)) return false;
        if (tag === 'grid') {
          if (!p.columns) return false;
          // Wide boards need small tiles. Keep controls and nested layouts
          // within the ordinary eight-column limit.
          if (p.columns > 8) {
            for (let k = i + 1; items[k]?.depth > depth; k++) {
              const tile = items[k];
              if (tile.tag !== 'text' && !(tile.tag === 'box' && !tile.press && tile.depth === depth + 1))
                return false;
            }
          }
        }
        if (tag === 'input') {
          if (!p.type || !p.change || !p.label) return false;
          if (p.type !== 'text') {
            if (p.maxLength || (p.enter && p.type !== 'number')) return false;
          } else if (
            [p.checked, p.value, p.min, p.max, p.step, p.display].some(
              (v) => v !== undefined
            )
          )
            return false;
          if (p.type === 'range' || p.type === 'number') {
            if (
              p.checked !== undefined ||
              p.value === undefined ||
              !inRange(p, p.value)
            )
              return false;
          } else if (
            p.type === 'checkbox' &&
            (p.checked === undefined ||
              [p.value, p.min, p.max, p.step].some((v) => v !== undefined))
          )
            return false;
          if (p.type === 'time' && !timed(p)) return false;
        }
        if (tag === 'polyline' && (!p.points || !p.stroke)) return false;
        if (tag === 'polygon' && (!p.points || p.points.length < 3 || (!p.fill && !p.stroke)))
          return false;
        if (tag === 'select' && !chosen(p)) return false;
        if (tag === 'metric' && !p.label) return false;
        if (tag === 'box') {
          if (!p.press && (p.pressed !== undefined || p.disabled !== undefined))
            return false;
          let named = !!p.label;
          for (let k = i + 1; p.press && items[k]?.depth > depth; k++) {
            if (held(items[k])) return false;
            named ||= !!(items[k].text?.trim() || items[k].label);
          }
          if (p.press && !named) return false;
        }
        if (tag === 'chart') {
          const { kind, label, labels, series, mark } = p;
          if (!kind || !label || !labels || !series) return false;
          if (series.some(([, values]) => values.length !== labels.length))
            return false;
          if (mark !== undefined && mark >= labels.length) return false;
          if (p.total !== undefined && !p.change) return false;
          if (p.scrub && (p.change || mark === undefined)) return false;
          if (
            p.change &&
            (!p.step || series[0][1].some((value) => !inRange(p, value)))
          )
            return false;
        }
        if ((p.marks || p.tones) && tag !== 'table') return false;
        if (tag === 'table') {
          const { head, rows, marks = [], tones: toned = [], strong = [] } = p;
          if (!head || !rows || rows.some((row) => row.length !== head.length))
            return false;
          if (p.rowKeys && (p.rowKeys.length !== rows.length || new Set(p.rowKeys).size !== rows.length)) return false;
          // Its rows are in `marks`. One `mark` is a chart's.
          if (p.mark !== undefined) return false;
          if (!ordered(marks.map((at) => [at]), [rows.length])) return false;
          if (!ordered(strong.map((at) => [at]), [head.length])) return false;
          if (!ordered(toned.map(([row, column]) => [row, column]), [rows.length, head.length]))
            return false;
        }
        if (
          (worded.includes(tag) || p.type === 'text') !==
            (p.text !== undefined) ||
          (p.heard !== undefined && p.type !== 'text')
        )
          return false;
        if (tag === 'button' && (!p.press || !p.text?.trim())) return false;
        if (
          tag === 'text' &&
          (drawing
            ? p.x === undefined || p.y === undefined
            : [p.anchor, p.rotate, p.opacity].some(
                (v) => v !== undefined
              ))
        )
          return false;
        if (tag === 'path' && (!p.d || !readPath(p.d))) return false;
        if (tag === 'arc') {
          const { from, to } = p;
          if ([p.cx, p.cy, p.r, from, to].includes(undefined)) return false;
          // One turn at most, either way.
          if (Math.abs((to ?? 0) - (from ?? 0)) > 360 + 1e-6) return false;
        }
        if (tag === 'svg' && (!p.width || !p.height || !p.label)) return false;
        if (
          tag === 'rect' &&
          (p.x === undefined ||
            p.y === undefined ||
            p.width === undefined ||
            p.height === undefined)
        )
          return false;
        if (
          tag === 'circle' &&
          (p.cx === undefined || p.cy === undefined || p.r === undefined)
        )
          return false;
        if (tag === 'ellipse' && [p.cx, p.cy, p.rx, p.ry].includes(undefined))
          return false;
        if (tag === 'sector') {
          const { from, to, fill } = p;
          if ([p.cx, p.cy, p.r, fill].includes(undefined)) return false;
          // One turn at most, clockwise from the top.
          if (from === undefined || to === undefined) return false;
          if (to < from || to - from > 360 + 1e-6) return false;
        }
        if (tag === 'line' && [p.x1, p.x2, p.y1, p.y2].includes(undefined))
          return false;
        if (p.press && tag !== 'button' && tag !== 'box' && !p.label)
          return false;
        if ((p.pointer || p.keyboard || p.drag) && (!p.label || p.press))
          return false;
        if (p.pointer && p.drag) return false;
      }
      return true;
    }, 'Invalid JSX layout'),
});

/**
 * Keep a range honest about its own value. Bounds a model computes can cross
 * each other or pass the value; widen them, because the value is what every
 * formula on the page is using. `clamped` is the value a person could have
 * reached instead, for the runtime to offer to the control's own handler.
 */
export function fitRange(p: {
  tag?: unknown;
  type?: unknown;
  min?: unknown;
  max?: unknown;
  value?: unknown;
  change?: unknown;
  series?: unknown;
}): { fit: () => void } | undefined {
  let values = [p.value];
  if (p.tag === 'chart') {
    const list = Array.isArray(p.series) ? p.series[0]?.[1] : undefined;
    if (!p.change || !Array.isArray(list)) return;
    values = list;
  } else if (
    p.tag !== 'input' ||
    (p.type !== 'range' && p.type !== 'number' && p.type !== 'time')
  )
    return;
  const { min } = p;
  let { max } = p;
  if (![min, max, ...values].every(Number.isFinite)) return;
  const low = min as number;
  max = Math.max(low, max as number);
  const high = max as number;
  const least = Math.min(...(values as number[]));
  const most = Math.max(...(values as number[]));
  if (max === p.max && least >= low && most <= high) return;
  return {
    fit() {
      p.min = Math.min(low, least);
      p.max = Math.max(high, most);
    },
  };
}

/** The props of a tag that hold a list of what it draws, where the tag does not see to one that is left out itself. */
const guestLists: Record<string, readonly string[]> = {
  map: ['places', 'tracks', 'rings', 'arcs', 'rays', 'sectors', 'runways'],
  plot: ['lines', 'areas', 'dots', 'rules'],
  timeline: ['spans'],
  meter: ['parts', 'zones', 'marks'],
  tokens: ['parts'],
  graph: ['nodes'],
  sequence: ['messages'],
  steps: ['items'],
  player: ['captions'],
  vectors: ['arrows', 'forces'],
  runway: ['spans', 'marks'],
  table: ['rows'],
  facts: ['rows'],
  chart: ['labels', 'values', 'series'],
};
// The numbered press callbacks stay in the same QuickJS context as state.
// `read` charges for a text, here as in the code the compiler writes.
export const jsxRuntime = /* @__PURE__ */ (() => `${totalRuntime}
 // Read one entry of a list, a string or a record. A record's fields carry a
 // dollar sign, so no name written by the model is a built-in property.
 const place=key=>typeof key==="string"&&/^(0|[1-9]\\d*)$/.test(read(key))?Number(key):key;
 s.at=(from,key)=>{
   if(Array.isArray(from)||typeof from==="string"){
     key=place(key);
     return typeof key==="number"?from[key]:undefined;
   }
   if(from===null||typeof from!=="object")throw Error("Expected a list or a record");
   const field="$"+String(read(key));
   return Object.prototype.hasOwnProperty.call(from,field)?from[field]:undefined;
 };
 // Write one entry of a list, or the one after its last. As in JavaScript, a
 // key that is no place, such as -1, changes nothing one can see.
 s.put=(list,key,make)=>{
   if(!Array.isArray(list))throw Error("Expected a list");
   key=place(key);
   const at=Number.isInteger(key)&&key>=0?key:-1;
   const value=make(list[at]);
   if(at>list.length)throw Error("No place "+at+" in a list of "+list.length);
   if(at>=0)list[at]=value;
 };
 // A list that a const takes apart. A text is one of its characters.
 s.entries=(from,names)=>{
   if(Array.isArray(from)||typeof from==="string")return spread(from);
   throw Error(names+" needs a list, and got "+(from&&typeof from==="object"?"a record":typeof from==="function"?"a function":String(from)));
 };
 // A record that is taken apart. A field that it lacks is only undefined.
 s.fields=(from,names)=>{
   if(from==null)throw Error(names+" needs a record, and got "+from);
   return from;
 };
 // Text for text. The built-in reads dollar signs in the new text as orders.
 s.swap=(from,old,by,all)=>{
   if(typeof from!=="string")throw Error("Expected text");
   old=word(old);by=word(by);
   const at=from.indexOf(old);
   const parts=!all?at<0?[from]:[from.slice(0,at),from.slice(at+old.length)]:old?from.split(old):["",...from.split(""),""];
   if(from.length+(parts.length-1)*(by.length-old.length)>16384)throw Error("Text too long: one text holds at most 16,384 characters");
   return parts.join(by);
 };
 // A record may have a field of its own called length.
 s.size=from=>{
   if(Array.isArray(from)||typeof from==="string")return from.length;
   const own=from.$length;
   if(own!==null&&(typeof own==="object"||typeof own==="function"))throw Error("Expected a length");
   return own;
 };
 // Whole days, for a language that has no dates.
 ${dateRuntime}
 // Numbers as people write them. The guest has no locale data, so this is
 // the English form of the three styles, with the currencies' own signs. A
 // setting it has no word for is the usual one, and never costs the answer.
 const signs=new Map([["USD","$"],["EUR","€"],["GBP","£"],["JPY","¥"],["CNY","CN¥"],["INR","₹"],["KRW","₩"],["CAD","CA$"],["AUD","A$"],["NZD","NZ$"],["MXN","MX$"],["BRL","R$"],["ILS","₪"],["VND","₫"],["PHP","₱"],["HKD","HK$"],["TWD","NT$"],["XCD","EC$"],["XAF","FCFA\\u00a0"],["XOF","F\\u202fCFA\\u00a0"],["XPF","CFPF\\u00a0"]]);
 const whole=new Set("AFN ALL BIF CLP COP DJF GNF HUF IDR IQD IRR ISK JPY KMF KPW KRW LAK LBP MGA MMK PKR PYG RWF SLL SOS SYP UGX VND VUV XAF XOF XPF YER".split(" "));
 const thousandths=new Set(["BHD","JOD","KWD","LYD","OMR","TND"]);
 // Half of the last digit rounds away from zero, whatever its binary form.
 const round=(size,digits)=>(size*10**digits<1e15?size*(1+Number.EPSILON):size).toFixed(digits);
 // A count of digits may be a text, and is used several times.
 const digit=v=>v==null?v:Number(read(v));
 const format=(value,{style="decimal",currency,minimumFractionDigits:least,maximumFractionDigits:most,maximumSignificantDigits:figures,minimumIntegerDigits:lead=1,notation="standard",signDisplay="auto",useGrouping=true})=>{
   if(typeof value!=="number")throw Error("Expected number");
   if(!["percent","currency"].includes(style))style="decimal";
   if(style==="currency"&&!(typeof currency==="string"&&/^[A-Z]{3}$/.test(currency)))throw Error("Expected a currency code");
   if(!Number.isFinite(value))return String(value);
   [least,most,figures,lead]=[least,most,figures,lead].map(digit);
   if(style==="percent")value*=100;
   const compact=notation==="compact";
   const step=notation==="scientific"?1:notation==="engineering"?3:0;
   const usual=step&&style==="currency"?[0,0]:style==="currency"?(whole.has(currency)?[0,0]:thousandths.has(currency)?[3,3]:[2,2]):style==="percent"?[0,0]:[0,3];
   const size=Math.abs(value);
   if(size>=1e21&&!step)return String(value);
   const tails=["","K","M","B","T"];
   let power=0;
   if(compact)while(power<4&&size/1000**power>=1000)power++;
   const digits=scaled=>{
     let [low,high]=compact?[0,scaled&&scaled<1?1-Math.floor(Math.log10(scaled)):scaled<9.95?1:0]:usual;
     low=least??Math.min(low,most??20);high=most??Math.max(high,least??0);
     if(figures!==undefined&&scaled){low=0;high=figures-1-Math.floor(Math.log10(scaled));if(high<0){const unit=10**-high;scaled=Math.round(scaled/unit)*unit;high=0}}
     low=Math.min(20,Math.max(0,low));high=Math.min(20,Math.max(low,high));
     return [round(scaled,high),low];
   };
   // The digits before the power of ten, as the number itself writes them.
   const [lone,tens]=size.toExponential().split("e").map(Number);
   let ten=step?Math.floor(tens/step)*step:0;
   let [text,low]=digits(step?lone*10**(tens-ten):size/1000**power);
   if(step&&Number(text)>=10**step){ten+=step;[text,low]=digits(1)}
   if(compact&&power<4&&Number(text)>=1000)[text,low]=digits(size/1000**++power);
   let [int,part=""]=text.split(".");
   while(part.length>low&&part.endsWith("0"))part=part.slice(0,-1);
   int=int.padStart(Math.min(21,lead),"0");
   let grouped="";
   if(useGrouping&&!(compact&&int.length<5))while(int.length>3){grouped=","+int.slice(-3)+grouped;int=int.slice(0,-3)}
   text=int+grouped+(part?"."+part:"")+(step?"E"+ten:tails[power]);
   const some=/[1-9]/.test(text);
   const sign=signDisplay==="never"?"":value<0&&some?"-":signDisplay==="always"||(signDisplay==="exceptZero"&&some)?"+":"";
   if(style==="percent")return sign+text+"%";
   if(style==="currency")return sign+(signs.get(currency)??currency+"\\u00a0")+text;
   return sign+text;
 };
 // String(n).toLocaleString(...) means the number. Words stay as they are.
 s.format=(value,options)=>{
   if(typeof value!=="string")return format(value,options);
   return /^-?\\d+(\\.\\d+)?$/.test(read(value))&&Object.keys(options).length?format(Number(value),options):value;
 };
 const word=v=>{
   if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")throw Error("Expected text");
   return String(v);
 };
 const list=(v,what)=>{if(!Array.isArray(v))throw Error("Expected a list of "+what);return v};
 // Words past what a field holds end in an ellipsis, and never in half a
 // character. Too many of them never cost the reader the answer.
 const cut=(v,most)=>typeof v==="string"&&v.length>most?v.slice(0,most-1).replace(/[\\ud800-\\udbff]$/,"")+"\\u2026":v;
 // Colors as people write them, in the one form the host takes.
 const meant=new Map([["success","good"],["ok","good"],["positive","good"],["green","good"],["warning","warn"],["caution","warn"],["amber","warn"],["yellow","warn"],["orange","warn"],["danger","bad"],["error","bad"],["negative","bad"],["red","bad"],["critical","bad"],["note","info"],["blue","info"],["neutral","info"]]);
 const themed=new Set(${JSON.stringify(themed)});
 const color=v=>{
   if(typeof v!=="string"||themed.has(v))return v;
   // What a color says has four names here, and many elsewhere.
   if(!/^#[0-9a-f]+$/i.test(read(v)))return meant.get(v.toLowerCase())??v;
   const hex=v.toLowerCase();
   return hex.length===4||hex.length===5?"#"+hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3]:hex.length===9?hex.slice(0,7):hex;
 };
 // SVG says so where there is no line, or nothing inside of one, and CSS where a card is as it was.
 const unseen=v=>v==="none"||v==="transparent";
 // A callout and a pill say one of four things. Anything else is the first.
 const toned=rest=>{rest.tone=["good","warn","bad"].includes(rest.tone)?rest.tone:"info"};
 const four=["good","warn","bad","info"];
 // A time of day as whole minutes after midnight: a number, "14:30" or "2:30 pm".
 const minutes=v=>{
   let n=v;
   if(typeof v==="string"){
     const text=read(v).trim();
     const m=/^(\\d{1,2})(?::(\\d\\d))?(?::\\d\\d)?\\s*([ap])\\.?m?\\.?$/i.exec(text)||/^(\\d{1,2}):(\\d\\d)(?::\\d\\d)?()$/.exec(text);
     n=m?((m[3]?Number(m[1])%12:Number(m[1]))+(/p/i.test(m[3])?12:0))*60+Number(m[2]||0):text?Number(text):NaN;
   }
   if(typeof n!=="number"||!Number.isFinite(n))throw Error('Expected a time: minutes after midnight, or "HH:MM"');
   return Math.round(n);
 };
 // Tags whose children are their words, and tags that give a value.
 const worded=["text","button","note","badge"],valued=["input","select","choice"];
 // What a model wrote for an amount: 2, "2" or "2px".
 const amount=v=>typeof v==="string"?parseFloat(read(v)):typeof v==="number"?v:NaN;
 const take=(rest,key)=>{const v=rest[key];delete rest[key];return v};
 // The ways to say that something is not there.
 const off=v=>v==null||v===false||v===""||v==="none"||v===0;
 // A path as SVG writes it, checked sign by sign. It comes back in one form:
 // each step with its letter, and one space between its numbers.
 const takes={M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,A:7,Z:0};
 const pathOf=d=>{
   if(typeof d!=="string"||!read(d).trim())throw Error("path needs d, such as \\"M 10 10 L 50 10\\"");
   // A sum that went wrong, written into the text.
   const wrong=/NaN|Infinity|undefined|null/.exec(d);
   if(wrong)throw Error("path d has "+wrong[0]+" where a number belongs");
   const signs=d.match(/[a-zA-Z]|[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?|[^\\s,]/g);
   let out="",letter="",args=[],steps=0,owed=false;
   const few=()=>Error("path d: "+letter+" takes "+takes[letter.toUpperCase()]+" numbers at a time");
   for(let i=0;i<signs.length;i++){
     let sign=signs[i];
     if(/^[a-zA-Z]$/.test(sign)){
       const kind=sign.toUpperCase();
       if(!(kind in takes))throw Error("path d has "+sign+", which is no path command");
       // A letter is owed its numbers at least once.
       if(owed||args.length)throw few();
       if(!steps&&kind!=="M")throw Error("path d must begin with M");
       letter=sign;
       owed=kind!=="Z";
       if(!owed){out+=sign;steps++}
       continue;
     }
     const kind=letter.toUpperCase();
     if(!takes[kind])throw Error(letter?"path d has a number after "+letter:"path d must begin with M");
     // The two flags of an arc need no space after them.
     if(kind==="A"&&(args.length===3||args.length===4)){
       if(!/^[01]/.test(sign))throw Error("path d: the two flags of an arc are 0 or 1");
       if(sign.length>1)signs[i--]=sign.slice(1);
       sign=sign[0];
     }
     const n=Number(sign);
     if(n!==n)throw Error("path d has "+sign+", which is no number");
     if(!(Math.abs(n)<=${pathLimits.far}))throw Error("path d has "+sign+", and numbers end at ${pathLimits.far} either way");
     args.push(Math.round(n*1000)/1000);
     if(args.length<takes[kind])continue;
     out+=letter+args.join(" ");
     args=[];steps++;owed=false;
     // More pairs after the first of a move are lines.
     if(kind==="M")letter=letter==="M"?"L":"l";
   }
   if(owed||args.length)throw few();
   if(steps>${pathLimits.steps})throw Error("path d has "+steps+" steps, and one path takes at most ${pathLimits.steps}: draw it as several paths");
   if(out.length>${pathLimits.length})throw Error("path d has "+out.length+" characters, and one path takes at most ${pathLimits.length}: draw it as several paths");
   return out;
 };
 // The places, turns and sizes of a transform, as SVG writes them.
 const moves=text=>{
   const ops=[];
   for(const [,name,inside] of read(text).matchAll(/([a-zA-Z]+)\\s*\\(([^)]*)\\)/g)){
     const n=inside.split(/[\\s,]+/).filter(Boolean).map(Number);
     if(!n.length||!n.every(Number.isFinite))throw Error("g transform has "+name+"("+inside+"), which needs numbers");
     if(name==="translate"&&n.length<3)ops.push(["t",n[0],n[1]||0]);
     else if(name==="rotate"&&n.length!==2&&n.length<4)ops.push(["r",n[0],n[1]||0,n[2]||0]);
     else if(name==="scale"&&(n.length===1||n.length===2&&n[0]===n[1]))ops.push(["s",n[0]]);
     else throw Error(name==="scale"?"g transform scale takes one number, the same across and down":"g transform takes translate(x, y), rotate(degrees) and scale(n), not "+name+"("+inside+")");
   }
   return ops;
 };
 // Where the view box of the drawing begins, and a shape right in it as if that were 0 0.
 let corner=[0,0],joined=0;
 const moved=(rest,tag)=>{
   const [x,y]=corner,by={x,cx:x,x1:x,x2:x,y,cy:y,y1:y,y2:y};
   // A group is at 0 0 where it does not say, and turns about a point of its own.
   if(tag==="g")for(const key of ["x","y"]){const at=(rest[key]??0)-by[key];if(at)rest[key]=at;else delete rest[key]}
   else for(const key of Object.keys(by))if(typeof rest[key]==="number")rest[key]-=by[key];
   if(Array.isArray(rest.points))rest.points=rest.points.map(at=>Array.isArray(at)?at.map((n,i)=>typeof n==="number"?n-corner[i]:n):at);
   for(const [key,by] of [["dragX",x],["dragY",y]])if(Array.isArray(rest[key]))rest[key]=rest[key].map(n=>typeof n==="number"?n-by:n);
 };
 // A place in the drawing goes back to the answer as the answer counts.
 const placed=f=>{const [x,y]=corner;return x||y?(a,b,...more)=>f(a+x,b+y,...more):f};
 const lines=["line","polyline","path","arc"];
 // The same path where the drawing begins elsewhere. Its form is that of pathOf, and only what is counted from the
 // drawing moves: the steps with a large letter, and the first. Nothing where a path holds no more.
 const shifted=d=>{
   let far=false,first=true;
   const to=(n,by)=>{const at=Math.round((n-by)*1000)/1000;if(!(Math.abs(at)<=${pathLimits.far}))far=true;return at};
   const [x,y]=corner;
   const out=d.replace(/([A-Za-z])([^A-Za-z]*)/g,(step,letter,rest)=>{
     const start=first;first=false;
     if(letter==="Z"||letter>"Z"&&!start)return step;
     const n=rest.split(" ").map(Number);
     if(letter==="V")n[0]=to(n[0],y);
     else if(letter==="A"){n[5]=to(n[5],x);n[6]=to(n[6],y)}
     else for(let i=0;i<n.length;i++)n[i]=to(n[i],i%2?y:x);
     return letter+n.join(" ");
   });
   return far||out.length>${pathLimits.length}?undefined:out;
 };
 // How a shape looks, also under the names SVG has for it. A value that says
 // nothing here is left out, and never costs the answer.
 const look=(rest,tag)=>{
   const least=Math.min(1,...["opacity","fillOpacity","strokeOpacity"].map(key=>amount(take(rest,key))).filter(v=>v===v));
   if(least<1)rest.opacity=Math.max(0,least);
   if(tag==="g"||tag==="text")return;
   let dash=take(rest,"dash");
   const usual=take(rest,"strokeDasharray");
   if(dash===undefined)dash=usual;
   if(Array.isArray(dash))dash=dash[0];
   // Its first number is the length of a dash. Other words ask for the usual one.
   if(typeof dash==="string"){const n=/\\d*\\.?\\d+/.exec(read(dash));dash=n?Number(n[0]):!off(dash)}
   if(dash===true)dash=6;
   if(typeof dash==="number"&&dash>0)rest.dash=Math.min(4096,dash);
   if(!lines.includes(tag))return;
   const way=take(rest,"arrow"),end=!off(take(rest,"markerEnd")),start=!off(take(rest,"markerStart"));
   const arrow=way===undefined?(start&&end?"both":start?"start":end&&"end"):off(way)?false:way==="start"||way==="both"?way:"end";
   if(arrow)rest.arrow=arrow;
   const cap=take(rest,"cap"),written=take(rest,"strokeLinecap");
   if((cap===undefined?written:cap)==="round")rest.cap="round";
 };
 // The props of a shape that look() reads, and those that say where it is. A
 // drawing of hundreds of shapes is redrawn while a control moves, and most of
 // them have a few of these: a visit goes through the props that are there.
 const drawn=new Map([
   ...["opacity","fillOpacity","strokeOpacity","dash","strokeDasharray","arrow","markerEnd","markerStart","cap","strokeLinecap"].map(key=>[key,"look"]),
   ...["x","y","x1","y1","x2","y2","cx","cy","r","rx","ry","width","height"].map(key=>[key,"place"]),
 ]);
 // The lists of a tag. {n > 0 && [...]}, {rows.length && [...]} and {ready ? [...] : null} leave none where there is nothing to show,
 // and that is an empty one. An alone 0 can be a mark. What is undefined where the answer begins is a name
 // that was not written right.
 const lists=${jsLiteral(guestLists)};
 const listed=(rest,tag)=>{
   const moved=begun(),out=v=>v===null||v===false||v===undefined&&moved;
   for(const key of lists[tag]){
     const v=rest[key];
     // A plot has to know that something was left out.
     if(key in rest&&(out(v)||v===0&&key!=="marks"))rest[key]=tag==="plot"?[false]:[];
     // Nor is one entry of several that is not there anything to draw.
     else if(Array.isArray(v)&&tag!=="plot"&&v.some(out)){
       // Null among plain values has a place of its own, as in ["Wind", null, 12].
       const kept=v.filter(e=>!out(e)),plain=kept.length&&!kept.some(e=>typeof e==="object");
       rest[key]=plain?v.filter(e=>e!==false):kept;
     }
   }
 };
 // A shape with less than no size is a mistake where the answer begins. Where a control has taken it there, it is not drawn.
 const sizes={rect:["width","height"],svg:["width","height"],circle:["r"],ellipse:["rx","ry"],sector:["r"],arc:["r"]};
 // Turn the props a model writes into the fixed shape the host validates.
 // Null is nothing to draw at this setting.
 const shape={
   // A view box says which part of the plane is drawn. The numbers in the
   // drawing are in it, so its size is the size, and width and height are only
   // how large the page would show it. What it holds moves to begin at 0 0.
   svg(rest){
     const box=take(rest,"viewBox");
     corner=[0,0];joined=0;
     if(box===null||typeof box==="string"&&!/\\d/.test(read(box))||!["string","object"].includes(typeof box))return;
     const [x,y,wide,high]=(typeof box==="string"?box.split(/[\\s,]+/).filter(Boolean):Array.isArray(box)?box:[]).map(Number);
     if(Number.isFinite(x)&&Number.isFinite(y)&&wide>0&&high>0){
       rest.width=wide;rest.height=high;
       corner=[x,y];
     // One that begins at 0 0 cuts nothing off, and leaves the size to the width and the height.
     }else if((wide===0||high===0)&&rest.width===undefined&&rest.height===undefined)rest.width=0;
     else if(x!==0||y!==0)throw Error('svg viewBox needs four numbers, such as "0 0 320 200"');
   },
   // A group is a place, then a turn about a point, then a size. A transform
   // in that order is the same thing. Any other comes to one without the point.
   g(rest){
     for(const key of ["x","y","rotate","scale","cx","cy"])if(rest[key]!==undefined&&!Number.isFinite(rest[key]))throw Error("g "+key+" must be a number");
     const {x=0,y=0,rotate=0,scale=1,cx=0,cy=0}=rest;
     let ops=[["t",x,y],["r",rotate,cx,cy],["s",scale]];
     const transform=take(rest,"transform");
     if(typeof transform==="string")ops=ops.concat(moves(transform));
     ops=ops.filter(([kind,a,b])=>kind==="t"?a||b:kind==="r"?a:a!==1);
     let at=[0,0],turn=0,size=1,about=[0,0];
     if(/^t?r?s?$/.test(ops.map(op=>op[0]).join(""))&&ops.every(([kind,a])=>kind!=="s"||a>0)){
       for(const [kind,a,b,c] of ops){
         if(kind==="t")at=[a,b];
         else if(kind==="r"){turn=a;about=[b,c]}
         else size=a;
       }
     }else{
       let a=1,b=0;
       const shift=(x,y)=>{at=[at[0]+a*x-b*y,at[1]+b*x+a*y]};
       for(const [kind,n,px,py] of ops){
         if(kind==="t")shift(n,px);
         else if(kind==="s"){a*=n;b*=n}
         else{
           const cos=Math.cos(n*Math.PI/180),sin=Math.sin(n*Math.PI/180);
           shift(px,py);
           [a,b]=[a*cos-b*sin,b*cos+a*sin];
           shift(-px,-py);
         }
       }
       turn=Math.atan2(b,a)*180/Math.PI;
       size=Math.hypot(a,b);
     }
     if(size===0&&begun())return null;
     if(!(size>0&&size<=100))throw Error("g scale must be above 0 and at most 100");
     turn-=360*Math.ceil(turn/360-0.5);
     if(!turn)about=[0,0];
     for(const [key,v] of [["x",at[0]],["y",at[1]],["rotate",turn],["cx",about[0]],["cy",about[1]],["scale",size]]){
       const n=Math.round(v*1000)/1000;
       if(n===(key==="scale"?1:0))delete rest[key];else rest[key]=n;
     }
   },
   path(rest){
     // One that is written step by step can go back to none.
     if((rest.d==null||rest.d===false||typeof rest.d==="string"&&!rest.d.trim())&&begun())return null;
     rest.d=pathOf(rest.d);
   },
   polyline:rest=>Array.isArray(rest.points)&&rest.points.length<2?null:undefined,
   // Two points hold no region between them. Where the answer begins that is a mistake.
   polygon:rest=>Array.isArray(rest.points)&&(rest.points.length<2||rest.points.length<3&&begun())?null:undefined,
   // As many columns as there are things to show, which are none now.
   grid(rest){
     if(rest.columns===0)rest.columns=1;
   },
   // An open curve on a circle. It may go back, and one turn at most.
   arc(rest){
     for(const key of ["cx","cy","r","from","to"])if(!Number.isFinite(rest[key]))throw Error("arc needs a number for "+key);
     const {from,to}=rest;
     rest.from=from-360*Math.floor(from/360);
     rest.to=rest.from+Math.max(-360,Math.min(360,to-from));
   },
   // Words in a drawing begin, end or have their middle at their place, and
   // turn about it. Elsewhere the page sets them.
   text(rest,children,onChange,drawing){
     const anchor=take(rest,"anchor"),written=take(rest,"textAnchor");
     const weight=take(rest,"weight"),heavy=take(rest,"fontWeight");
     const font=amount(take(rest,"fontSize"));
     const thick=weight===undefined?heavy:weight;
     if(thick==="bold"||thick==="bolder"||amount(thick)>=600)rest.weight="bold";
     // The face of code, also for who names such a face as SVG does.
     const code=take(rest,"code"),face=take(rest,"fontFamily");
     if(code===undefined?typeof face==="string"&&/mono|courier|menlo|consolas/i.test(read(face)):!off(code))rest.code=true;
     if(!drawing){for(const key of ["rotate","opacity","fillOpacity","strokeOpacity"])delete rest[key];return}
     const at=anchor===undefined?written:anchor;
     if(at==="start"||at==="end")rest.anchor=at;
     if(rest.size===undefined&&font<=11)rest.size="small";
     if(rest.size===undefined&&font>=16)rest.size="large";
     if(rest.rotate===undefined)return;
     if(!Number.isFinite(rest.rotate))throw Error("text rotate must be a number of degrees");
     rest.rotate-=360*Math.ceil(rest.rotate/360-0.5);
     if(!rest.rotate)delete rest.rotate;
   },
   input(rest){
     // As in HTML, a field without a type holds text.
     if(rest.type===undefined&&typeof rest.value==="string")rest.type="text";
     if(rest.type==="text"){
       // One line, as the page draws it, and only what a field may hold.
       rest.text=rest.value==null?"":word(rest.value).replace(${unfit}," ");
       for(const key of ["value","checked","min","max","step","display"])delete rest[key];
       const most=Number(rest.maxLength);
       if(most>=1)rest.maxLength=Math.min(${longest},Math.floor(most));else delete rest.maxLength;
       return;
     }
     delete rest.maxLength;
     if(rest.type==="checkbox")return;
     if(rest.type==="time"){
       for(const key of ["checked","display"])delete rest[key];
       if(rest.value==null||rest.value==="")throw Error('A time input needs a value: minutes after midnight, or "HH:MM"');
       // A time of day goes round: 25:00 is one in the morning.
       const at=minutes(rest.value);
       rest.value=at-${day}*Math.floor(at/${day});
       const edge=(v,none)=>v==null||v===""?none:Math.min(${day - 1},Math.max(0,minutes(v)));
       let low=edge(rest.min,0),high=edge(rest.max,${day - 1});
       // Limits that cross each other, or midnight, are none. The host widens
       // them to a value outside, as it does for a range.
       if(low>high){low=0;high=${day - 1}}
       rest.min=low;rest.max=high;
       const step=Math.round(digit(rest.step));
       if(step>1)rest.step=Math.min(${day / 2},step);else delete rest.step;
       return;
     }
     const typed=rest.type==="number";
     rest.min??=typed?${-bound}:0;
     rest.max??=typed?${bound}:100;
     // A limit past what an input holds is no limit, and a large one is whole.
     const held=(v,round)=>typeof v!=="number"||Math.abs(v)<=${fine}?v:Math.max(${-bound},Math.min(${bound},round(v)));
     // A part of a way that has no length now.
     if(rest.step===0&&rest.max<=rest.min)delete rest.step;
     if(typeof rest.step==="number"&&rest.step>0&&rest.step<${1 / grain})
       throw Error("Input step must be at least ${1 / grain}. Use a smaller unit and rescale the values and limits");
     rest.min=held(rest.min,Math.ceil);rest.max=held(rest.max,Math.floor);
     if(rest.display!==undefined)rest.display=word(rest.display);
   },
   select(rest,children,onChange){
     let options=rest.options;
     let values;
     if(options===undefined){
       const flat=[];
       const walk=nodes=>{for(const n of nodes){if(Array.isArray(n))walk(n);else if(n)flat.push(n)}};
       walk(children);
       options=flat.map(n=>{if(n.tag!=="option")throw Error("Expected option");return n.children.map(word).join("")});
       values=flat.map((n,i)=>n.props.value??options[i]);
     }else values=list(options,"options");
     // Nothing to choose from now. One that was never given its choices is refused.
     if(!options.length&&(rest.options||children.some(v=>v!==undefined)))return null;
     rest.options=options.map(v=>cut(word(v),120));
     // The value is one of the choices. A number among choices that are words
     // is a position, on every render, so its handler gets positions. Among
     // choices that are written numbers it is one of those numbers.
     // Anything else is no choice yet, which shows as an empty control.
     const {value}=rest;
     if(typeof value==="number"&&values.every(v=>typeof v==="string")&&!values.every(v=>read(v).trim()&&Number.isFinite(Number(v))))values=values.map((_,i)=>i);
     let at=values.indexOf(value);
     if(at<0&&(typeof value==="string"||typeof value==="number"))at=values.findIndex(v=>read(String(v))===String(value));
     rest.value=at;
     // State that names a choice which is not there, as opposed to none.
     if(at<0&&value!==null&&value!==undefined&&value!=="")rest.lost=true;
     return i=>onChange(values[i]);
   },
   metric(rest){
     // {n ? 5 / n : null} has no value where a control takes n to nothing.
     rest.text=rest.value===null&&begun()?"":cut(word(rest.value),${longest});delete rest.value;
     // Keep formatted values and placeholders as written. A bare number
     // (including the string returned by toFixed) takes the supplied unit.
     const unit=take(rest,"unit");
     if(unit!=null&&unit!==false){
       if(typeof unit!=="string"||unit.length>64)throw Error("metric unit: expected up to 64 characters");
       const label=unit.trim(),value=read(rest.text).trim();
       if(label&&/^[+−-]?(?:\\d[\\d,.]*|\\.\\d+)(?:e[+-]?\\d+)?$/i.test(value)){
         const text=/^[$€£¥]$/.test(label)?value.replace(/^([+−-]?)/,"$1"+label):value+(/^[%°′″'"]/.test(label)?"":" ")+label;
         rest.text=cut(text,${longest});
       }
     }
     // It says one of four things, or nothing.
     if(!four.includes(rest.tone))delete rest.tone;
     const detail=rest.detail==null||rest.detail===false?"":word(rest.detail).replace(/\\s+/g," ").trim();
     if(detail)rest.detail=cut(detail,240);else delete rest.detail;
   },
   chart(rest,children,onChange){
     const {values}=rest;
     delete rest.values;
     rest.labels=list(rest.labels,"labels").map(v=>cut(word(v),120));
     rest.series=rest.series===undefined||values&&values.length&&!rest.series.length?[["",list(values,"values")]]:list(rest.series,"series");
     if(!rest.series.length||!rest.labels.length&&rest.series.every(one=>Array.isArray(one)&&Array.isArray(one[1])&&!one[1].length))return null;
     // The nearest label. A place outside the chart is none.
     const mark=rest.mark==null?-1:Number(read(rest.mark));
     if(mark>=0&&mark<rest.labels.length)rest.mark=Math.min(rest.labels.length-1,Math.round(mark));else delete rest.mark;
     const own=Array.isArray(rest.series[0])?rest.series[0][1]:undefined;
     if(!onChange||!Array.isArray(own)){delete rest.total;return}
     const chart=s.fitTotal(rest,own);
     // The handler also gets the whole new list, so it cannot get it wrong.
     return (at,value)=>onChange(at,value,chart?s.share(chart,at,value,rest):own.map((n,i)=>i===at?value:n));
   },
   // Angles go round. Keep one turn, from a start between 0 and 360.
   sector(rest){
     let {from,to}=rest;
     if(!Number.isFinite(from)||!Number.isFinite(to))return;
     // A hair too far is nothing, not all of the way round.
     if(to<from&&from-to<1e-6)from=to;
     if(to<from)[from,to]=from<=360&&to>=0?[from,to+360]:[to,from];
     const start=from-360*Math.floor(from/360);
     rest.from=start;
     rest.to=start+Math.min(360,to-from);
   },
   table(rest){
     // Built column by column, it has none at first.
     if(Array.isArray(rest.columns)&&!rest.columns.length&&(begun()||Array.isArray(rest.rows)&&!rest.rows.length))return null;
     rest.head=list(rest.columns,"columns").map(v=>cut(word(v),600));
     delete rest.columns;
     // A cell is a value, or a value and what it means: [value, tone] or a
     // record of the two. A tone that is none of the four is left out.
     const tones=[];
     rest.rows=list(rest.rows,"rows").map((row,r)=>list(row,"cells").map((cell,c)=>{
       // {n ? 5 / n : null} is an empty cell where a control takes n to nothing.
       if(cell===null&&begun())return "";
       if(cell===null||typeof cell!=="object")return cut(word(cell),600);
       const pair=Array.isArray(cell)?cell:[cell.$value??cell.$text??cell.$label,cell.$tone??cell.$color??cell.$status];
       if(pair.length<1||pair.length>2)throw Error("A table cell is a value, or a value and a tone");
       const tone=color(pair[1]);
       if(four.includes(tone))tones.push([r,c,tone]);
       return cut(word(pair[0]),600);
     }));
     if(tones.length>64)throw Error("A table takes up to 64 toned cells");
     if(tones.length)rest.tones=tones;
     // The rows to point out: a place or a list of them, or the first cell of
     // a row. A place outside the table is none.
     const rows=rest.rows,marks=new Set();
     for(const v of Array.isArray(rest.mark)?rest.mark:[rest.mark]){
       if(typeof v!=="number"&&typeof v!=="string")continue;
       if(typeof v==="string"&&rest.rowKeys){
         const pos=rest.rowKeys.indexOf(v);
         if(pos>=0)marks.add(pos);
         continue;
       }
       const at=typeof v==="string"&&!read(v).trim()?-1:Number(v);
       if(at>=0&&at<rows.length)marks.add(Math.min(rows.length-1,Math.round(at)));
       else if(at!==at){const named=rows.findIndex(row=>row[0]===v);if(named>=0)marks.add(named)}
     }
     delete rest.mark;
     if(marks.size)rest.marks=[...marks].sort((a,b)=>a-b);
     // The columns that stand out, in the same way: a name of one, or a place.
     const strong=new Set();
     for(const v of Array.isArray(rest.strong)?rest.strong:[rest.strong]){
       if(typeof v!=="number"&&typeof v!=="string")continue;
       const named=typeof v==="string"?rest.head.indexOf(v):-1;
       const at=named>=0?named:typeof v==="string"&&!read(v).trim()?-1:Number(v);
       if(at>=0&&at<rest.head.length)strong.add(Math.min(rest.head.length-1,Math.round(at)));
     }
     delete rest.strong;
     if(strong.size)rest.strong=[...strong].sort((a,b)=>a-b);
   },
   note:toned,
   badge:toned,
   facts(rest){
     const rows=list(rest.rows,"facts rows");
     if(rows.length>32)throw Error("facts takes up to 32 rows");
     // A row is a name and a value: a pair, or a record of the two.
     rest.rows=rows.map(row=>{
       const pair=Array.isArray(row)?row:row&&typeof row==="object"?[row.$label??row.$name??row.$key??row.$term,row.$value??row.$definition]:[];
       if(pair.length!==2||pair[0]==null||pair[1]==null&&!(pair[1]===null&&begun()))throw Error("Each row of facts is a name and a value");
       return pair.map(v=>v===null?"":cut(word(v),600));
     });
   },
   details(rest){
     if(typeof rest.label!=="string"||!read(rest.label).trim())throw Error("details needs a label");
     // How it starts. The page keeps what the reader does with it.
     if(rest.open)rest.open=true;else delete rest.open;
   },
 };
 shape.choice=shape.select;
 // The tags with a file of their own. Each turns its props into its item and
 // holds nothing else: what is between its tags is its own to read.
 // The host gives the code of one when the program first draws it, so that an
 // answer does not pay for those it lacks.
 const partTags=new Set(${JSON.stringify(partTags)}),parts=new Map();
 const isPart=tag=>partTags.has(tag);
 const part=tag=>{
   let made=parts.get(tag);
   if(!made)parts.set(tag,made=load(tag)(word,list,color));
   return made;
 };
 s.view=root=>{
   const items=[],actions=[],pointers=[],keys=[],enters=[];
   let visits=0;
   // A list, a gap in it and a component count as well, but draw nothing.
   const full=()=>Error("One child of the stack draws at most ${itemsMost} things: every shape, text, group and control in it counts. Draw many small shapes as one path, or fewer of them");
   function visit(node,depth,level,parent){
     if(++visits>${4 * itemsMost})throw full();
     if(level>32||depth>8)throw Error("View too large: elements go at most 8 deep");
     if(Array.isArray(node)){for(const child of node)visit(child,depth,level+1,parent);return}
     if(node===false||node===true||node==null)return;
     // {message && <text/>} is the empty message when there is none, and
     // {list.length && <table/>} is 0. Neither is something to draw.
     if(node===0||node!==node||typeof node==="string"&&!node.trim())return;
     if(typeof node==="string"||typeof node==="number")node={tag:"text",props:{},children:[node]};
     if(typeof node.tag!=="string")throw Error("Expected an element, a text or a number");
     if(items.length>=${itemsMost})throw full();
     const {props,children}=node;
     let tag=node.tag;
     // What a person does with a control travels with its place, which has room for so many.
     const early=()=>{if(items.length>${slots})throw Error("A control must be among the first ${slots} things of its child of the stack: put this "+tag+" before the drawing, or directly under the outer stack")};
     const {onPress,onChange,onPointer,onKey,onDrag,onEnter,onMark,...rest}=props;
     if(lists[tag])listed(rest,tag);
     // It was given nothing to draw, as arrows={[]} says, or a control took all of it to nothing.
     // It is not there then, and never stops the control. What it needs and was not given is refused.
     const none=()=>{if(!depth)items.push({tag:"stack",depth})};
     if(isPart(tag)){
       if(parent==="svg"||parent==="g")throw Error(tag+" cannot be inside a drawing: put it beside the svg");
       // What it gives back is called with what a person did: a place, or a place and a value.
       // A checklist bound directly to its own state setter needs the new
       // list. A callback or any other setter still receives the index first.
       const ownList=tag==="steps"&&onChange&&Array.isArray(rest.checked)&&
         rest.checked.every(v=>typeof v==="boolean")&&hooks.some(h=>h.set===onChange&&state[h.index]===rest.checked);
       const act=part(tag)(rest,children,{onPress,onChange:ownList?(_,on,all)=>onChange(all):onChange,onDrag,onMark,begun:begun()});
       if(act===null)return none();
       items.push({tag,depth,...rest});
       if(act){early();actions[items.length]=act}
       return;
     }
     // A line without a color is not seen. A path with nothing inside is a line, which has ink if it does not say.
     if(lines.includes(tag)&&(tag!=="path"||unseen(rest.fill))){
       if(unseen(rest.stroke)){rest.stroke="ink";rest.opacity=0}
       else if(tag==="path"&&!rest.stroke)rest.stroke="ink";
     }
     // A polygon defaults to an empty interior. Other closed shapes default
     // to ink, so preserve an explicit request for just the stroke.
     if(unseen(rest.fill)&&rest.stroke&&!unseen(rest.stroke)){
       if(${JSON.stringify(outlineShapes)}.includes(tag))rest.outline=true;
       if(tag==="polygon"||rest.outline)delete rest.fill;
     }
     for(const key of ["fill","stroke","tone"])if(rest[key]!==undefined){
       const said=rest[key]=color(rest[key]);
       const bare=unseen(said)&&(key==="stroke"||tag==="box"||tag==="path"||tag==="polyline");
       if(tag==="polyline"&&key==="fill"&&said&&!bare)throw Error("polyline has nothing inside to fill: draw the region as a polygon, and the line over it");
       if(typeof said==="string"&&(themed.has(said)||/^#[0-9a-f]{6}$/.test(said)))continue;
       // {late && "bad"} is no color where it is not late, and {late.length && "bad"} is 0 there.
       if(!(key==="fill"?["polygon","sector"]:["polyline"]).includes(tag)&&(!said||bare))delete rest[key];
       // A callout, a pill and a number have a look without one.
       else if(!["note","badge","metric"].includes(tag))throw Error(tag+" "+key+": "+(typeof said==="string"?JSON.stringify(said.slice(0,40)):"that")+' is not a color here. Write one of the page, such as "ink", "good" or "paper", its background, or one of your own, such as "#7c3aed"');
     }
     if(rest.label!==undefined)rest.label=cut(rest.label,120);
     let change=onChange;
     if((valued.includes(tag)||onChange!==undefined)&&typeof onChange!=="function")throw Error("Expected input callback");
     const drawing=parent==="svg"||parent==="g";
     if(shape[tag]){
       change=shape[tag](rest,children,onChange,drawing);
       if(change===null)return none();
       if(change===undefined)change=onChange;
     }
     if(tag==="svg"&&(rest.width===0||rest.height===0))return none();
     if(sizes[tag]&&sizes[tag].some(key=>rest[key]<0)&&begun())return none();
     if(drawing){
       if(parent==="svg"&&(corner[0]||corner[1])){
         // Those right after a path that is in a group of its own are in it too.
         const d=tag==="path"&&joined!==items.length?shifted(rest.d):undefined;
         if(d!==undefined)rest.d=d;
         // One too long for that stays as it is, in a group that moves it.
         else if(tag==="path"){
           if(joined!==items.length){
             const group={tag:"g",depth};
             moved(group,"g");
             items.push(group);
             if(items.length>=${itemsMost})throw full();
           }
           depth++;
           joined=items.length+1;
         }else moved(rest,tag);
       }
       let styled=false;
       for(const key in rest){
         const kind=drawn.get(key);
         if(kind==="look")styled=true;
         // To the thousandth, as in a path. More digits show nothing and fill the frame.
         else if(kind&&typeof rest[key]==="number")rest[key]=Math.round(rest[key]*1000)/1000;
       }
       if(styled)look(rest,tag);
       // Sampled curves can exceed the points field. Keep every vertex in
       // a checked path, joining the ends only for a polygon.
       if((tag==="polygon"||tag==="polyline")&&Array.isArray(rest.points)&&rest.points.length>128){
         const closed=tag==="polygon";
         if(rest.points.length>512)
           throw Error(tag+" has "+rest.points.length+" points, and takes at most 512: draw it as a path");
         if(!rest.stroke&&!(closed&&rest.fill))throw Error(closed?"polygon needs fill or stroke":"polyline needs stroke");
         // Validate before rounding, and round before joining so a long list
         // of trigonometric coordinates fits the guest's text budget.
         const coordinate=n=>{
           if(!Number.isFinite(n)||Math.abs(n)>${pathLimits.far})throw Error(tag+" needs a finite coordinate within ${pathLimits.far}");
           return Math.round(n*1000)/1000;
         };
         rest.d=pathOf("M"+Array.from(rest.points,at=>{
           if(!Array.isArray(at)||at.length!==2)throw Error(tag+" needs [x,y] pairs");
           return coordinate(at[0])+" "+coordinate(at[1]);
         }).join("L")+(closed?"Z":""));
         delete rest.points;
         tag="path";
       }
       if(Array.isArray(rest.points))rest.points=rest.points.map(at=>Array.isArray(at)?at.map(n=>typeof n==="number"?Math.round(n*1000)/1000:n):at);
     }
     // The pointer is in the coordinates of the drawing, and a group has its own.
     if(parent==="g"&&(onDrag!==undefined||onPointer!==undefined))throw Error(tag+" with "+(onDrag!==undefined?"onDrag":"onPointer")+" cannot be inside a g: draw it outside the group");
     const item={tag,depth,...rest};
     items.push(item);
     if(onPointer!==undefined){
       if(typeof onPointer!=="function")throw Error("Expected pointer callback");
       pointers[items.length-1]=placed(onPointer);item.pointer=true;
     }
     if(onDrag!==undefined){
       if(typeof onDrag!=="function")throw Error("Expected drag callback");
       if(onPointer)throw Error("Use onDrag or onPointer");
       if(onPress!==undefined)throw Error("Use onDrag or onPress, not both");
       pointers[items.length-1]=placed(onDrag);item.drag=true;
     }
     if(onKey!==undefined){
       if(typeof onKey!=="function")throw Error("Expected key callback");
       keys[items.length-1]=onKey;item.keyboard=true;
     }
     if(onEnter!==undefined&&(rest.type==="text"||rest.type==="number")){
       if(typeof onEnter!=="function")throw Error("Expected Enter callback");
       enters[items.length-1]=onEnter;item.enter=true;
     }
     // A press on a row of a table moves its mark, or does what the answer says.
     if(onMark!==undefined&&tag==="table"){
       if(typeof onMark!=="function")throw Error("Expected mark callback");
       early();item.scrub=true;actions[items.length]=onMark;
     }
     // One of the two moves a chart. Changing its values says more.
     else if(onMark!==undefined&&onChange===undefined){
       if(typeof onMark!=="function")throw Error("Expected mark callback");
       item.mark=Math.min(item.labels.length-1,Math.max(0,Math.round(read(props.mark??0))||0));
       early();item.scrub=true;actions[items.length]=onMark;
     }
     if(change&&(valued.includes(tag)||tag==="chart")){if(rest.type!=="text")early();actions[items.length]=change;item.change=true}
     if(onPress!==undefined){
       if(typeof onPress!=="function")throw Error("Expected press callback");
       actions[items.length]=onPress;item.press=true;
     }
     if(worded.includes(tag)){
       const words=children.filter(x=>typeof x!=="boolean"&&x!=null);
       if(!words.every(x=>typeof x==="string"||typeof x==="number"))throw Error("Expected text");
       item.text=cut(words.join(""),tag==="badge"?80:${longest});
       if((tag==="note"||tag==="badge")&&!item.text.trim()){
         // Its label is all a callout says. With no words at all there is
         // nothing to draw, as for a condition that is false.
         if(tag==="note"&&item.label){item.text=item.label;delete item.label}
         else if(depth)items.pop();
         else items[0]={tag:"stack",depth};
       }
     }else if(tag!=="select"&&tag!=="choice")for(const child of children)visit(child,depth+1,level+1,tag);
     if(tag==="box"){
       const at=items.indexOf(item);
       const inside=items.slice(at+1);
       // A card with controls of its own is not a button around them.
       if(item.press&&inside.some(p=>p.press||p.change||p.pointer||p.keyboard||p.drag||p.scrub||p.tag==="chart"||p.tag==="table"||p.tag==="details"||${JSON.stringify(scrolled)}.includes(p.tag))){
         delete item.press;actions[at+1]=undefined;
       }
       if(!item.press){delete item.pressed;delete item.disabled}
       // Nothing to read on it: it goes by its number.
       else if(!item.label&&!inside.some(p=>p.label||p.text!==undefined&&p.text.trim()))item.label=String(items.filter(p=>p.tag==="box"&&p.press).length);
     }
   }
   visit(root,0,0);
   return {type:"view",items,activate:code=>{
     // A text, or null for Enter. Everything else is a number.
     if(typeof code==="string"){
       const [i,text]=JSON.parse(code);
       return text===null?enters[i](items[i].text??items[i].value):actions[i+1](text);
     }
     if(code>0){
       const payload=Math.floor((code-1)/${itemsMost});
       if(!payload)return actions[code]();
       const i=(code-1)%${itemsMost};
       if(payload<${pointerBase})return keys[i](${jsLiteral(
  viewKeys
)}[payload-1]);
       const offset=payload-${pointerBase};
       const point=Math.floor(offset/${phases.length});
       return pointers[i](point%${side},Math.floor(point/${side}),${jsLiteral(
  phases
)}[offset%${phases.length}]);
     }
     const index=(-code-1)%${slots};
     const payload=Math.floor((-code-1)/${slots});
     if(isPart(items[index].tag)){
       const at=payload%${slots},value=(Math.floor(payload/${slots})-${chartBound * grain})/${grain};
       // A plot has a mark and a handle, and a list of steps to tick has a tick for each.
       return items[index].tag==="plot"||items[index].change?actions[index+1](at,value):actions[index+1](value);
     }
     if(items[index].scrub)return actions[index+1](Math.floor(payload/${slots})/${grain}-${chartBound});
     if(items[index].tag==="chart")return actions[index+1](payload%${slots},(Math.floor(payload/${slots})-${chartBound * grain})/${grain});
     const value=payload<${wholes}?(payload-${fine * grain})/${grain}:payload-${wholes + bound};
     actions[index+1](items[index].type==="checkbox"?!!value:value);
   }};
 };
`)();
