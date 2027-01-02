/**
 * Say what each saved reply shows, in words a judge can compare with a
 * written description of the ideal answer: the prose, an outline of every
 * block as it opens, and what the results become when each control is moved
 * to its ends, an interior value or another choice.
 *
 *   npx tsx eval/describe.mts <answers.json> <out.json>
 *
 * Nothing here knows a question. It reads frames, as the page does.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { answerUiLimits } from '@threadplane/content/messages';
import { readReply } from './reply';
import { controlOutput } from './control-output';
import { localReader } from './local-probes';
import type { InputValue } from '../src/api';
import { refuseRegion } from '../src/block-lines';
import { compileAnswerUi } from '../src/compiler-api';
import { createRuntime } from '../src/runtime';
import { mergeUpdate } from '../src/protocol';
import { viewEnter, viewText } from '../src/view-input';
import * as codes from '../src/view/codes';
import { describePart, isPart, partLines } from '../src/view/parts';
import { isFit, roomIn, timeText } from '../src/view/text';
import type { Answer } from './generate.mts';

/* eslint-disable @typescript-eslint/no-explicit-any -- frames, as the scorer reads them */
type Item = any;
type Frame = { revision: number; nodes: any[] };

interface MetricFrame {
  inputs: { label: string; value: number }[];
  metrics: { label: string; text: string }[];
}

export interface Probe {
  /** What was done, such as `Wind speed → 40`. */
  did: string;
  /** Lines of the outline that are different afterwards. */
  now: string[];
  /** A result changed beyond the edited field, even if omitted from the outline. */
  outputChanged?: boolean;
  /** Only for an independent, accepted edit of a numeric field. */
  numericEdit?: { control: string; to: number; after: MetricFrame };
  refused?: true;
}
export interface BlockReport {
  /** Why it does not compile or run. */
  failure?: string;
  /** One line for each thing on screen, indented by nesting. */
  outline: string[];
  /** Full values for checking numeric examples without parsing the shortened outline. */
  initial?: MetricFrame;
  /** How many of each tag, with `input:range` and such for inputs. */
  parts: Record<string, number>;
  controls: number;
  probes: Probe[];
  source: string;
}
export interface ReplyReport {
  id: string;
  diagnostic?: string;
  instructionDigest?: string;
  turn: number;
  question: string;
  /** The prose the reader can copy. Older reports use block markers. */
  prose: string;
  /** For mixed replies, did any nonblank Markdown precede the first block? */
  proseBeforeBlock?: boolean;
  blocks: BlockReport[];
  /** Fences of an ordinary code language in the prose. */
  codeSamples: number;
  /** Looks like an answer component in a source-code fence. Review only. */
  answerInCode?: boolean;
  ms: number;
  error?: string;
  messageFailure?: string;
  /** A root fence that resembles an interactive block but stayed Markdown. */
  unparsedFence?: boolean;
}

const short = (text: unknown, most = 90) => {
  const s = String(text ?? '').replace(/\s+/g, ' ');
  return s.length > most ? s.slice(0, most - 1) + '…' : s;
};
const list = (values: readonly unknown[], most = 8) =>
  values.length > most
    ? [...values.slice(0, most - 2), '…', ...values.slice(-1)].join(', ') + ` (${values.length})`
    : values.join(', ');
const num = (n: number) => String(Number(n.toFixed(3)));

/** What a cell of a table says beyond its words. */
const toneAt = (p: Item, row: number, column: number) => {
  const tone = p.tones?.find(([r, c]: [number, number]) => r === row && c === column)?.[2];
  return tone ? ` (${tone})` : '';
};

function line(p: Item): string {
  const name = p.label ? ` "${short(p.label, 60)}"` : '';
  const off = p.disabled ? ' (disabled)' : '';
  switch (p.tag) {
    case 'input':
      if (p.type === 'checkbox') return `checkbox${name} = ${p.checked ? 'on' : 'off'}${off}`;
      if (p.type === 'text') return `text field${name} = "${short(p.text, 40)}"${off}`;
      if (p.type === 'time') return `time field${name} = ${timeText(p.value)} [${timeText(p.min)} to ${timeText(p.max)}, step ${p.step ?? 1} min]${off}`;
      return `${p.type === 'range' ? 'slider' : 'number field'}${name} = ${p.display ? `"${p.display}" (${num(p.value)})` : num(p.value)} [${num(p.min)} to ${num(p.max)}, step ${num(p.step ?? 1)}]${off}`;
    case 'select':
    case 'choice':
      return `${p.tag}${name} = "${p.options[p.value] ?? ''}" of [${list(p.options)}]${off}`;
    case 'note':
      return `${p.tone} note${name}: "${short(p.text, 140)}"`;
    case 'badge':
      return `${p.tone} badge: "${short(p.text, 40)}"`;
    case 'facts':
      return `facts${name}: ${p.rows.length} rows` + p.rows.slice(0, 8).map(([key, value]: string[]) => `\n      ${short(key, 40)}: ${short(value, 60)}`).join('') + (p.rows.length > 8 ? '\n      …' : '');
    case 'details':
      return `details${name}${p.open ? ' (open)' : ' (closed at first)'}`;
    case 'button':
      return `button "${short(p.text, 50)}"${p.pressed === undefined ? '' : p.pressed ? ' (pressed)' : ' (not pressed)'}${off}`;
    case 'metric':
      return `metric${name} = "${short(p.text, 70)}"${p.tone ? ` (${p.tone})` : ''}${p.detail ? `, detail "${short(p.detail, 120)}"` : ''}`;
    case 'text':
      return `text${p.size ? ' ' + p.size : ''}${p.tone ? ' ' + p.tone : ''}: "${short(p.text, 140)}"`;
    case 'table':
      return `table${name}: columns [${list(p.head)}], ${p.rows.length} rows${p.scrub ? ', rows can be pressed' : ''}` +
        p.rows.slice(0, 6).map((r: string[], at: number) => `\n      | ${r.map((c, k) => short(c, 30) + toneAt(p, at, k)).join(' | ')}${p.marks?.includes(at) ? '  ← marked' : ''}`).join('') +
        (p.rows.length > 6 ? `\n      | …${p.marks?.some((at: number) => at > 5) ? ` (marked rows: ${p.marks.map((at: number) => at + 1).join(', ')})` : ''}` : '');
    case 'chart':
      return `${p.kind} chart${name}${p.unit ? ` (${p.unit})` : ''}: labels [${list(p.labels)}]` +
        p.series.map(([title, values]: [string, number[]]) => `\n      series ${title ? `"${title}" ` : ''}[${list(values.map(num))}]`).join('') +
        (p.mark === undefined ? '' : `, mark at "${p.labels[p.mark]}"`) +
        (p.change ? `, values can be dragged [${num(p.min)} to ${num(p.max)}]` : '') +
        (p.scrub ? ', mark can be moved' : '') +
        (p.total ? `, total ${num(p.total)}` : '');
    case 'box':
      return `box${name}${p.fill ? ` fill ${p.fill}` : ''}${p.press ? (p.pressed === undefined ? ' (pressable)' : p.pressed ? ' (pressable, pressed)' : ' (pressable, not pressed)') : ''}${off}`;
    case 'grid':
      return `grid of ${p.columns} columns`;
    case 'row':
    case 'stack':
      return p.tag;
    case 'svg':
      return `drawing${name} ${p.width}×${p.height}${p.pointer ? ' (pointer)' : ''}${p.keyboard ? ' (keys)' : ''}`;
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
    case 'player': {
      // What it can do, and then all it shows as it says so itself: `said` has the lines.
      const can = [
        p.scrub && (p.tag === 'steps' ? 'the current step can be moved' : p.tag === 'runway' ? 'the aircraft can be moved' : 'the mark can be moved'),
        p.change && (p.tag === 'compass' ? 'the first needle can be turned' : p.tag === 'player' ? `the step can be changed${p.play ? `, plays a step every ${num(p.play)} ms${p.loop ? ' and goes round' : ''}` : ''}` : 'steps can be ticked'),
        p.press && (p.tag === 'cells' ? 'cells can be pressed' : 'nodes can be pressed'),
        p.drag && (p.tag === 'map' ? 'the aircraft can be dragged' : p.tag === 'vectors' ? 'the head of the first arrow can be dragged' : 'the handle can be dragged'),
      ].filter(Boolean);
      return `${p.tag}${name}${can.length ? ` (${can.join(', ')})` : ''}${off}`;
    }
    default: {
      // A shape, or a tag newer than this file: say all it holds.
      const { tag, depth, ...rest } = p;
      void depth;
      const how = p.drag ? ' (draggable)' : p.press ? ' (pressable)' : p.pointer ? ' (pointer)' : '';
      const facts = Object.entries(rest)
        .filter(([key]) => !['label', 'drag', 'press', 'pointer', 'keyboard', 'dragX', 'dragY'].includes(key))
        .map(([key, value]) => `${key}=${short(typeof value === 'number' ? num(value) : JSON.stringify(value), 60)}`)
        .join(' ');
      return `${tag}${name}${how} ${facts}`;
    }
  }
}

/** What a code listing, a plot and the like show, in their own words: a line or a sentence each. */
function said(p: Item): string[] {
  // A map, a compass, arrows and a runway say themselves in sentences or phrases, which `partLines` tells apart.
  const all = (['map', 'compass', 'vectors', 'runway'].includes(p.tag)
    ? partLines(p)
    : (describePart(p) ?? '').split(p.tag === 'code' ? '\n' : /\n|(?<=\.) (?=[A-Z])/))
    .filter((text) => text.trim())
    .map((text) => short(text, 200));
  return all.length > 40 ? [...all.slice(0, 38), '…', all[all.length - 1]] : all;
}

/** A drawing is summed up unless it is small: its shapes by kind, and all of its words. */
function outline(frame: Frame, local: ReturnType<typeof localReader>, probes: Probe[] = [], room = 0): string[] {
  const out: string[] = [];
  frame.nodes.forEach((node) => {
    if (node.type !== 'view') {
      out.push(`${node.type}: ${short(JSON.stringify(node), 160)}`);
      return;
    }
    const items: Item[] = node.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      const pad = '  '.repeat(p.depth);
      out.push(pad + line(p));
      const rendered = local(p, probes.length < room);
      if (rendered) {
        out.push(...rendered.lines.slice(0, 40).map((text) => pad + '    ' + short(text, 200)));
        if (rendered.probe && probes.length < room) probes.push(rendered.probe);
        continue;
      }
      // Each line of what it shows is a line here, so a change names only what changed.
      if (isPart(p)) out.push(...said(p).map((text) => pad + '    ' + text));
      if (p.tag !== 'svg') continue;
      const inside: Item[] = [];
      while (items[i + 1]?.depth > p.depth) inside.push(items[++i]);
      if (inside.length <= 14) {
        for (const q of inside) out.push('  '.repeat(q.depth) + line(q));
        continue;
      }
      const kinds: Record<string, number> = {};
      for (const q of inside) kinds[q.tag] = (kinds[q.tag] ?? 0) + 1;
      out.push(`${pad}  shapes: ${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ')}`);
      const words = inside.filter((q) => q.tag === 'text').map((q) => short(q.text, 40));
      if (words.length) out.push(`${pad}  words: ${list(words.map((w) => `"${w}"`), 24)}`);
      for (const q of inside) if (q.drag || q.press || q.pointer) out.push('  '.repeat(q.depth) + line(q));
    }
  });
  return out;
}

function parts(frame: Frame) {
  const count: Record<string, number> = {};
  for (const node of frame.nodes)
    for (const p of node.items ?? []) {
      const key = p.tag === 'input' ? 'input:' + p.type : p.tag === 'chart' || p.tag === 'distribution' ? p.tag + ':' + p.kind : p.tag;
      count[key] = (count[key] ?? 0) + 1;
      for (const how of ['drag', 'press', 'pointer', 'scrub'] as const)
        if (p[how] && !['button'].includes(p.tag)) count[how] = (count[how] ?? 0) + 1;
      if (p.tag === 'chart' && p.change) count['chart:editable'] = (count['chart:editable'] ?? 0) + 1;
    }
  return count;
}

function metricFrame(frame: Frame): MetricFrame {
  const result: MetricFrame = { inputs: [], metrics: [] };
  for (const node of frame.nodes) {
    if (node.type !== 'view') continue;
    for (const { tag, type, label, value, text } of node.items) {
      if (!label) continue;
      if (tag === 'input' && (type === 'number' || type === 'range')) result.inputs.push({ label, value });
      if (tag === 'metric') result.metrics.push({ label, text });
    }
  }
  return result;
}

interface Try {
  node: number;
  item: number;
  codes: InputValue[];
  did: string;
}
const editLimit = 24;

/** A few telling things to do to each control: both ends, the other choices, a press. */
function tries(frame: Frame) {
  const all: Try[] = [];
  const interior: Try[] = [];
  const adjacent: Try[] = [];
  frame.nodes.forEach((node, n) => {
    if (node.type !== 'view') return;
    let svg: Item;
    (node.items as Item[]).forEach((p, i) => {
      if (p.tag === 'svg') svg = p;
      if (p.disabled) return;
      const name = p.label ?? p.text ?? p.tag;
      const add = (code: InputValue, to: string, ...then: InputValue[]) =>
        all.push({ node: n, item: i, codes: [code, ...then], did: `${short(name, 50)} → ${to}` });
      if (p.enter) add(viewEnter(i), 'Enter');
      if (p.type === 'text') {
        for (const text of ['', 'A new draft'.slice(0, roomIn(p))]) {
          if (text === p.text) continue;
          add(viewText(i, text), JSON.stringify(text));
          // Empty fields often do nothing on Enter until some text is typed.
          if (text && p.enter && !p.text)
            add(viewText(i, text), JSON.stringify(text) + ' then Enter', viewEnter(i));
        }
      } else if ((p.type === 'range' || p.type === 'number') && p.max > p.min) {
        // A number field without limits has ends nobody would type.
        const wide = p.max - p.min > 1e8;
        // The page sets a typed number on the nearest step, so the probe types one that is on a step.
        const step = p.step ?? 1;
        const snap = (v: number) => Math.min(p.max, Math.max(p.min, codes.stepBase(p.min) + Math.round((v - codes.stepBase(p.min)) / step) * step));
        const ends = wide ? [snap(p.value * 2 || 10), snap(p.value / 2)] : [p.min, p.max];
        for (const v of ends) if (v !== p.value && v >= p.min && v <= p.max) add(codes.viewChange(i, Number(v.toFixed(6))), num(v));
        // A cycle can look identical at both ends. Try an interior step
        // without displacing any of the other controls from the probe budget.
        if (!wide && p.type === 'range') {
          const sample = (v: number): Try => ({
            node: n, item: i, codes: [codes.viewChange(i, v)], did: `${short(name, 50)} → ${num(v)}`,
          });
          const mid = Number(snap((p.min + p.max) / 2).toFixed(6));
          if (mid > p.min && mid < p.max && mid !== p.value) interior.push(sample(mid));
          // Even the midpoint can land on a whole number of turns.
          for (const value of [p.value + step, p.value - step]) {
            const next = Number(snap(value).toFixed(6));
            if (next > p.min && next < p.max && next !== mid && next !== p.value) {
              adjacent.push(sample(next));
              break;
            }
          }
        }
      } else if (p.type === 'time') {
        // Its limits, which are the ends of the day where it names none.
        for (const v of [p.min, p.max]) if (v !== p.value) add(codes.viewChange(i, v), timeText(v));
      } else if (p.type === 'checkbox') add(codes.viewChange(i, !p.checked), p.checked ? 'off' : 'on');
      else if (p.tag === 'select' || p.tag === 'choice')
        p.options.slice(0, 5).forEach((o: string, at: number) => at !== p.value && add(codes.viewChange(i, at), `"${short(o, 30)}"`));
      else if (isPart(p)) {
        const mark = (at: number, to: string) => at !== p.mark && add(codes.viewMark(i, at), to);
        if (p.tag === 'tokens')
          // The first two parts that mean something and are not the marked one.
          p.parts.map((part: string[], at: number) => [part, at] as const).filter(([part, at]: [string[], number]) => part[1] && at !== p.mark).slice(0, 2)
            .forEach(([part, at]: [string[], number]) => p.scrub && mark(at, `"${short(part[0], 30)}" marked`));
        else if (p.tag === 'sequence' && p.scrub)
          for (const at of new Set([0, p.messages.length - 1])) mark(at, `step ${at + 1} of ${p.messages.length}`);
        else if (p.tag === 'steps' && p.change) {
          for (const at of new Set([0, p.items.length - 1])) add(codes.viewChart(i, at, p.done?.[at] ? 0 : 1), `step ${at + 1} ${p.done?.[at] ? 'unticked' : 'ticked'}`);
        } else if (p.tag === 'steps' && p.scrub)
          for (const at of new Set([0, p.items.length - 1])) mark(at, `step ${at + 1} current`);
        else if (p.tag === 'graph' && p.press) {
          const free = p.nodes.findIndex((_: unknown, at: number) => !p.marked?.includes(at));
          for (const at of new Set([free, p.nodes.length - 1])) if (at >= 0) add(codes.viewMark(i, at), `node "${short(p.nodes[at][0], 30)}" pressed`);
        } else if ((p.tag === 'timeline' || p.tag === 'numberline') && p.scrub) {
          const count = codes.stepCount(p.min, p.max, p.step);
          for (const n of [0, count]) {
            const at = codes.stepPlace(p.min, p.max, p.step, n);
            if (at !== p.mark) add(codes.viewMark(i, n), `mark at ${p.format === 'clock' ? timeText(at) : num(at)}`);
          }
        } else if (p.tag === 'plot') {
          if (p.scrub && p.slide) for (const n of [0, p.slide[2]]) add(codes.viewMark(i, n), `mark at ${num(n ? p.slide[1] : p.slide[0])}`);
          if (p.drag && p.grid) {
            const [x0, x1, nx, y0, y1, ny] = p.grid;
            add(codes.viewHandle(i, 0, 0), `handle to ${num(x0)}, ${num(y0)}`);
            add(codes.viewHandle(i, nx, ny), `handle to ${num(x1)}, ${num(y1)}`);
          }
        } else if (p.tag === 'map' && p.drag) {
          // To the center, and east of it as far out as the farthest place.
          const far = Math.max(1, ...p.places.map(([, x, y]: number[]) => Math.round(Math.hypot(x, y) / p.step)));
          add(codes.viewHandle(i, 0, 0), `"${short(p.places[p.move][0], 30)}" moved to the center`);
          add(codes.viewHandle(i, 90, Math.min(9999, far)), `"${short(p.places[p.move][0], 30)}" moved to 090°, ${num(Math.min(9999, far) * p.step)}${p.unit ? ' ' + p.unit : ''} out`);
        } else if (p.tag === 'cells' && p.press) {
          // The first cell that is not marked, and the last.
          const total = p.rows.reduce((sum: number, row: [string, unknown[]]) => sum + row[1].length, 0);
          const free = Array.from({ length: total }, (_, at) => at).find((at) => !p.mark?.includes(at)) ?? -1;
          for (const at of new Set([free, total - 1])) if (at >= 0) add(codes.viewMark(i, at), `cell ${at} pressed`);
        } else if (p.tag === 'compass' && p.change) {
          // North, and a quarter and a half of the way round.
          const count = codes.turnSteps(p.step);
          for (const n of new Set([0, Math.floor(count / 4), Math.floor(count / 2)])) {
            const to = Number((n * p.step).toFixed(3));
            if (to !== p.needles[0][0]) add(codes.viewMark(i, n), `first needle turned to ${num(to)}°`);
          }
        } else if (p.tag === 'vectors' && p.drag) {
          // A quarter turn on, and twice as long.
          const [, bearing, length] = p.arrows[0];
          const far = Math.min(9999, Math.max(1, Math.round(length / p.lengthStep)));
          const round = codes.turnOf(p.step, bearing + 90);
          add(codes.viewHandle(i, round, far), `first arrow turned to ${num(Number((round * p.step).toFixed(3)))}°`);
          add(codes.viewHandle(i, codes.turnOf(p.step, bearing), Math.min(9999, far * 2)), `first arrow made ${num(Math.min(9999, far * 2) * p.lengthStep)} long`);
        } else if (p.tag === 'runway' && p.scrub) {
          const [most, origin] = [p.length + (p.stopway ?? 0), p.from ? p.displaced ?? 0 : 0];
          for (const n of [0, codes.stepCount(0, most, p.step, origin)]) {
            const at = codes.stepPlace(0, most, p.step, n, origin);
            if (at !== p.mark) add(codes.viewMark(i, n), `aircraft moved to ${num(at)} ${p.unit} from the near end`);
          }
        } else if (p.tag === 'player')
          for (const at of new Set([0, Math.floor(p.count / 2), p.count - 1])) if (at !== p.step) add(codes.viewMark(i, at), `step ${at + 1} of ${p.count}`);
      } else if (p.press) add(i + 1, 'pressed');
      else if (p.drag && svg) {
        for (const [x, y, where] of [[0, 0, 'top left'], [svg.width, svg.height, 'bottom right']] as const)
          add(codes.viewPointer(i, 'move', Math.floor(x), Math.floor(y)), `dragged toward the ${where}`);
      } else if (p.scrub && p.tag === 'table') {
        // The first row that is not marked, and the last.
        const free = p.rows.findIndex((_: unknown, at: number) => !p.marks?.includes(at));
        for (const at of new Set([free, p.rows.length - 1])) if (at >= 0) add(codes.viewChart(i, 0, at), `row ${at + 1} "${short(p.rows[at][0], 30)}" pressed`);
      } else if (p.scrub) {
        for (const at of [0, p.labels.length - 1]) if (at !== p.mark) add(codes.viewChart(i, 0, at), `mark at "${p.labels[at]}"`);
      } else if (p.tag === 'chart' && p.change) {
        // A comparison can hold one bar fixed and let only the other move.
        for (const at of new Set([0, p.labels.length - 1])) {
          const value = p.series[0][1][at] === p.max ? p.min : p.max;
          add(codes.viewChart(i, at, value), `value ${at + 1} to ${num(value)}`);
        }
      }
    });
  });
  // Typing and pressing Enter can share a probe but use two edits.
  const planned: Try[] = [];
  let room = editLimit;
  for (const t of all.concat(interior)) {
    if (t.codes.length > room) continue;
    planned.push(t);
    room -= t.codes.length;
    if (!room) break;
  }
  return { all: planned, adjacent };
}

// Some forms need more than one value before there is a result. Re-read the
// live controls after each edit so a changed option or limit is respected.
function nextFormEdit(frame: Frame, edits: Try[]) {
  const available = tries(frame).all.filter(({ node, item }) =>
    !edits.some(t => t.node === node && t.item === item));
  const field = available.find(({ node, item, codes }) => {
    const tag = frame.nodes[node].items[item].tag;
    if (!['input', 'select', 'choice'].includes(tag)) return false;
    // Enter and deletion are already tested on their own.
    return codes.length === 1 && (typeof codes[0] === 'number' || !!codes[0].text);
  });
  if (field || !edits.some(({ codes: [code] }) => typeof code !== 'number' && code.text)) return field;
  // A draft can stay local until submitted. Try one enabled action after
  // typing, without guessing between different actions or pressing toggles.
  const actions = available.filter(({ node, item }) => {
    const p = frame.nodes[node].items[item];
    return p.tag === 'button' && p.pressed === undefined;
  });
  return actions.length === 1 ? actions[0] : undefined;
}

// Compare the complete rendered data. The outline shortens long values and
// lists only additions, so it can't tell us about removals or reordering.
// A field reflecting its own new value is no evidence of a working result.
function output(frame: Frame, edits: Try[], local: ReturnType<typeof localReader>) {
  return frame.nodes.map((node, n) => {
    if (node.type !== 'view') return node;
    return node.items.map((p: Item, i: number) => {
      const rendered = local(p);
      if (rendered) return [p.tag, p.label, rendered.lines];
      // Moving a sample within a bin or changing an omitted line leaves
      // the picture unchanged. Compare the complete displayed summaries.
      if (p.tag === 'distribution' || p.tag === 'code') return describePart(p);
      return edits.some((t) => t.node === n && t.item === i) ? controlOutput(p) : p;
    });
  });
}

/** Replay each supplied value from the initial frame. These observations stay
 * separate from the standard probes used to score saved answers. */
export async function probeText(source: string, label: string, values: readonly string[]): Promise<Probe[]> {
  if (!values.length || values.length > editLimit) throw Error(`Supply 1–${editLimit} text values.`);
  const report = describe(source, await createRuntime(), undefined, frame => {
    const fields = frame.nodes.flatMap((node, n) => node.type !== 'view' ? [] :
      (node.items as Item[]).flatMap((p, i) => p.tag === 'input' && p.type === 'text' && p.label === label
        ? [{ node: n, item: i, field: p }] : []));
    if (fields.length !== 1 || fields[0].field.disabled || !fields[0].field.change)
      throw Error('Expected one editable text field labelled ' + JSON.stringify(label));
    const { node, item, field } = fields[0];
    return values.map(text => {
      if (!isFit(text) || text.length > roomIn(field)) throw Error('Invalid text value for ' + label);
      return { node, item, codes: [viewText(item, text)], did: `${label} → ${JSON.stringify(text)}` };
    });
  });
  if (report.failure) throw Error(report.failure);
  return report.probes;
}

function describe(
  source: string, engine: Awaited<ReturnType<typeof createRuntime>>, failure?: string,
  explicit?: (frame: Frame) => Try[],
): BlockReport {
  const report: BlockReport = { outline: [], parts: {}, controls: 0, probes: [], source };
  if (failure) return { ...report, failure };
  let programs: ReturnType<typeof compileAnswerUi>;
  try {
    refuseRegion(source);
    programs = compileAnswerUi(':::jsx\n' + source + '\n:::');
  } catch (error) {
    return { ...report, failure: 'does not compile: ' + short((error as Error).message, 200) };
  }
  const replay = <T,>(inspect: (guest: ReturnType<typeof engine.open>, frame: Frame) => T) => {
    const guest = engine.open();
    try {
      let frame: Frame | undefined;
      for (const p of programs) frame = guest.install(p) as Frame;
      if (!frame) throw Error('No frame');
      return inspect(guest, frame);
    } finally {
      guest.dispose();
    }
  };
  const local = localReader();
  const localProbes: Probe[] = [];
  const cost = (tries: Try[]) => tries.reduce((sum, t) => sum + t.codes.length, 0);
  let planned: ReturnType<typeof tries>;
  try {
    planned = replay((_, frame) => {
      if (explicit) {
        report.outline = outline(frame, local);
        return { all: explicit(frame), adjacent: [] };
      }
      const guest = tries(frame);
      report.outline = outline(frame, local, localProbes, editLimit - cost(guest.all));
      report.parts = parts(frame);
      const initial = metricFrame(frame);
      if (initial.inputs.length) report.initial = initial;
      return guest;
    });
  } catch (error) {
    if (explicit) throw error;
    return { ...report, failure: 'fails when it first runs: ' + short((error as Error).message, 200) };
  }
  const { all, adjacent } = planned;
  report.controls = new Set(all.map((t) => t.node + '.' + t.item)).size;
  const before = new Set(report.outline);
  const remaining = editLimit - cost(all) - localProbes.length;
  function apply(guest: ReturnType<typeof engine.open>, frame: Frame, t: Try) {
    let after = frame;
    for (const code of t.codes) {
      if (after !== frame) {
        const field = after.nodes[t.node]?.items?.[t.item];
        if (!field?.enter || field.disabled || field.type !== 'text') break;
      }
      const reply = guest.inputMessage(after.revision, t.node, code);
      if ('type' in reply) return;
      after = 'indices' in reply ? mergeUpdate(after, reply) : reply;
    }
    return after;
  }
  const probe = (single?: Try) => {
    const edits: Try[] = [];
    const did = () => edits.map((t) => t.did).join(' then ');
    try {
      replay((guest, frame) => {
        let after = frame;
        let outputChanged = false;
        let t = single ?? nextFormEdit(frame, edits);
        while (t) {
          edits.push(t);
          const next = apply(guest, after, t);
          if (!next) {
            report.probes.push({ did: did(), now: [], refused: true });
            return;
          }
          after = next;
          outputChanged = !isDeepStrictEqual(output(frame, edits, local), output(after, edits, local));
          if (single || outputChanged || cost(edits) >= remaining) break;
          t = nextFormEdit(after, edits);
        }
        if (!single && edits.length < 2) return;
        const now = outline(after, local).filter((line) => !before.has(line)).slice(0, 14);
        const observation: Probe = { did: did(), now, outputChanged };
        if (report.initial?.metrics.length && single && typeof single.codes[0] === 'number') {
          const field = frame.nodes[single.node].items[single.item];
          if (field.tag === 'input' && (field.type === 'range' || field.type === 'number') && field.label)
            observation.numericEdit = {
              control: field.label, to: codes.viewValue(single.codes[0]), after: metricFrame(after),
            };
        }
        report.probes.push(observation);
      });
    } catch (error) {
      report.probes.push({ did: did(), now: ['FAILED: ' + short((error as Error).message, 160)] });
    }
    return cost(edits);
  };
  // Keep the independent probes. Only spend spare edits on a sequence when
  // every individual edit worked but none changed the result.
  for (const t of all) probe(t);
  if (explicit) return report;
  const unchanged = () => report.probes.every((p) => p.outputChanged === false);
  let used = remaining >= 2 && report.controls > 1 && unchanged() ? probe() : 0;
  report.controls += localProbes.length;
  report.probes.push(...localProbes);
  for (const t of adjacent) {
    if (used >= remaining || !unchanged()) break;
    used += probe(t);
  }
  return report;
}

export async function describeAnswers(answers: Answer[]): Promise<ReplyReport[]> {
  const engine = await createRuntime();
  const reports: ReplyReport[] = [];
  for (const a of answers)
    a.replies.forEach((r, t) => {
      const report: ReplyReport = {
        id: a.id,
        ...(a.diagnostic && { diagnostic: a.diagnostic }),
        ...(a.instructionDigest && { instructionDigest: a.instructionDigest }),
        turn: t + 1,
        question: r.question,
        prose: '',
        blocks: [],
        codeSamples: 0,
        unparsedFence: false,
        ms: r.ms,
        ...(r.error ? { error: r.error } : {}),
      };
      reports.push(report);
      if (r.text.length > answerUiLimits().messageUnits) {
        report.messageFailure = 'message too large';
        return;
      }
      // Use the chat's root Markdown fences, block limits and copy text.
      const message = readReply(r.text, a.id);
      report.prose = message.copyText;
      let hasProse = false;
      for (const part of message.parts) {
        if (part.type === 'answer-ui') {
          if (!report.blocks.length && report.prose.trim()) report.proseBeforeBlock = hasProse;
          report.blocks.push(describe(part.source, engine, part.reason));
        } else if (part.type === 'markdown') {
          for (const node of part.markdown.root?.children ?? []) {
            // Whitespace around adjacent fences can leave empty paragraphs or breaks.
            if (node.type !== 'paragraph' || node.children.some((child) =>
              child.type === 'text' ? child.text.trim() : child.type !== 'soft-break' && child.type !== 'hard-break'
            )) hasProse = true;
            if (node.type !== 'code-block' || node.variant !== 'fenced' || !node.language) continue;
            if (/^(?:answer|threadplane)-ui-/.test(node.language)) report.unparsedFence = true;
            else {
              report.codeSamples++;
              if (/^(?:jsx|tsx|js|ts|javascript|typescript)$/i.test(node.language) &&
                  /\bfunction\s+Answer\s*\(/.test(node.text)) report.answerInCode = true;
            }
          }
        }
      }
    });
  return reports;
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const [, , file, out] = process.argv;
  const reports = await describeAnswers(JSON.parse(readFileSync(file, 'utf8')));
  writeFileSync(out, JSON.stringify(reports, null, 1));
  const blocks = reports.flatMap((r) => r.blocks);
  console.log(
    `${reports.length} replies, ${reports.filter((r) => r.blocks.length).length} with blocks, ${blocks.length} blocks, ${blocks.filter((b) => b.failure).length} that fail`
  );
  process.exit(0);
}
