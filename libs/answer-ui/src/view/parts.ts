import { unicodePart } from './unicode.js';
import { motionPart } from './motion-graph.js';
import { balancePart } from './balance.js';
import { counterexamplePart } from './counterexample.js';
import { lineagePart } from './lineage.js';
import { equationPart } from './equation.js';
import { slicePart } from './slice.js';
import { solidPart, describeSolid } from './solid.js';
import { describeFrames, drawFrames } from './frames.js';
import { tracesPart } from './traces.js';
import { editsPart } from './edits.js';
import { regionsPart } from './regions.js';
import type { ViewItem } from '../api.js';
import { describeCells, drawCells, type CellsItem } from './cells.js';
import { describeCode, drawCode, type CodeItem } from './code.js';
import { stepOf, turnOf, viewChart, viewHandle, viewMark } from './codes.js';
import { describeCompass, drawCompass, type CompassItem } from './compass.js';
import { describeFormula, drawFormula, type FormulaItem } from './formula.js';
import { describeGraph, drawGraph, type GraphItem } from './graph.js';
import { describeMap, drawMap, type MapItem } from './map.js';
import { describeMeter, drawMeter, type MeterItem } from './meter.js';
import { describeNumberline, drawNumberline, type NumberlineItem } from './numberline.js';
import { describeStrip, drawStrip, type StripItem } from './strip.js';
import { describeDistribution, drawDistribution, type DistributionItem } from './distribution.js';
import type { Drawing, Part } from './part.js';
import { describePlayer, drawPlayer, stopPlayer, type PlayerItem } from './player.js';
import { describePlot, drawPlot, type PlotItem } from './plot.js';
import { describeRunway, drawRunway, runwayRemaining, type RunwayItem } from './runway.js';
import { describeSequence, drawSequence, type SequenceItem } from './sequence.js';
import { describeSteps, drawSteps, type StepsItem } from './steps.js';
import { describeTimeline, drawTimeline, type TimelineItem } from './timeline.js';
import { describeTokens, drawTokens, type TokensItem } from './tokens.js';
import { describeVectors, drawVectors, type VectorsItem } from './vectors.js';

// The tags that each draw one thing by themselves. The frame validator has
// checked an item against the fields of its own tag, so here it is read as
// the item its file draws.
const make = () => document.createElement('div');
const as = <T>(p: ViewItem) => p as unknown as T;
/** Send what a person did. A value the encoding cannot carry is dropped, not sent. */
function tell({ press }: Drawing, code: () => number) {
  try {
    press(code());
  } catch {
    return;
  }
}
/** The one in use, else the first thing in it that can be used. */
const focus = (el: HTMLElement) =>
  el.querySelector<HTMLElement>('[tabindex="0"]') ??
  el.querySelector<HTMLElement>('button, input, [tabindex]');

/**
 * What each of them is in the page. Those a person can use send a mark, a
 * node, a cell or a step as `viewMark`, a tick as `viewChart`, and the handle
 * of a plot as `viewHandle`. What moves in steps travels as the number of its
 * step, which is exact: the mark of a timeline, the needle of a compass and
 * the aircraft on a runway as `viewMark`, and the head of an arrow and the
 * aircraft of a map, which move two ways, as `viewHandle`.
 */
export const tagParts: Partial<Record<ViewItem['tag'], Part>> = {
  unicode: unicodePart,
  motion: motionPart,
  balance: balancePart,
  counterexample: counterexamplePart,
  lineage: lineagePart,
  equation: equationPart,
  slice: slicePart,
  solid: solidPart,
  frames: {
    make,
    draw: (el, p, to) =>
      drawFrames(el, p, i => tell(to, () => viewMark(to.i, i)), to.disabled),
    focus,
  },
  traces: tracesPart,
  edits: editsPart,
  regions: regionsPart,
  numberline: {
    make,
    draw: (el, p, to) =>
      drawNumberline(el, as<NumberlineItem>(p), (n) => tell(to, () => viewMark(to.i, n)), to.disabled),
    focus,
  },
  strip: { make, draw: (el, p) => drawStrip(el, as<StripItem>(p)) },
  distribution: { make, draw: (el, p) => drawDistribution(el, as<DistributionItem>(p)) },
  code: { make, draw: (el, p) => drawCode(el, as<CodeItem>(p)) },
  tokens: {
    make,
    draw: (el, p, to) =>
      drawTokens(
        el,
        as<TokensItem>(p),
        { mark: (at) => tell(to, () => viewMark(to.i, at)) },
        to
      ),
    focus,
  },
  plot: {
    make,
    draw: (el, p, to) =>
      drawPlot(
        el,
        as<PlotItem>(p),
        {
          mark: (n) => tell(to, () => viewMark(to.i, n)),
          drag: (nx, ny) => tell(to, () => viewHandle(to.i, nx, ny)),
        },
        to
      ),
    focus,
  },
  graph: {
    make,
    draw: (el, p, to) =>
      drawGraph(
        el,
        as<GraphItem>(p),
        { press: (node) => tell(to, () => viewMark(to.i, node)) },
        to
      ),
    focus,
  },
  sequence: {
    make,
    draw: (el, p, to) =>
      drawSequence(
        el,
        as<SequenceItem>(p),
        { mark: (step) => tell(to, () => viewMark(to.i, step)) },
        to
      ),
    focus,
  },
  meter: { make, draw: (el, p) => drawMeter(el, as<MeterItem>(p)) },
  timeline: {
    make,
    draw(el, p, to) {
      const { min = 0, max = 0, step = 1 } = p;
      drawTimeline(
        el,
        as<TimelineItem>(p),
        // Its mark travels as the number of its step, which is exact on any axis.
        { onMark: (at) => tell(to, () => viewMark(to.i, stepOf(min, max, step, at))) },
        to
      );
    },
    focus,
  },
  formula: { make, draw: (el, p) => drawFormula(el, as<FormulaItem>(p)) },
  steps: {
    make,
    draw: (el, p, to) =>
      drawSteps(
        el,
        as<StepsItem>(p),
        {
          mark: (at) => tell(to, () => viewMark(to.i, at)),
          change: (at, on) => tell(to, () => viewChart(to.i, at, on ? 1 : 0)),
        },
        to
      ),
    focus,
  },
  map: {
    make,
    draw(el, p, to) {
      const { step = 1 } = p;
      drawMap(
        el,
        as<MapItem>(p),
        // Its bearing in whole degrees, and its range as the number of its steps.
        { move: (bearing, range) => tell(to, () => viewHandle(to.i, bearing, Math.round(range / step))) },
        to
      );
    },
    focus,
  },
  cells: {
    make,
    draw(el, p, to) {
      const item = as<CellsItem>(p);
      // A cell is counted through all rows from 0.
      const before = (row: number) => item.rows.slice(0, row).reduce((sum, [, cells]) => sum + cells.length, 0);
      drawCells(el, item, { press: (at, row) => tell(to, () => viewMark(to.i, before(row) + at)) }, to);
    },
    focus,
  },
  compass: {
    make,
    draw(el, p, to) {
      const { step = 1 } = p;
      drawCompass(
        el,
        as<CompassItem>(p),
        // Its needle travels as the number of its step from north.
        { change: (degrees) => tell(to, () => viewMark(to.i, turnOf(step, degrees))) },
        to
      );
    },
    focus,
  },
  vectors: {
    make,
    draw(el, p, to) {
      const item = as<VectorsItem>(p);
      const { step = 1, lengthStep = 1 } = item;
      drawVectors(
        el,
        item,
        // The head of its first arrow: the step round, and the step out.
        { change: (bearing, length) => tell(to, () => viewHandle(to.i, turnOf(step, bearing), Math.round(length / lengthStep))) },
        to
      );
    },
    focus,
  },
  runway: {
    make,
    draw(el, p, to) {
      const item = as<RunwayItem>(p);
      const { length, stopway = 0, step = 1 } = item;
      // Steps count from where distances do. The near end is step 0 and the far end the last.
      const origin = item.from ? item.displaced ?? 0 : 0;
      drawRunway(
        el,
        item,
        { mark: (at) => tell(to, () => viewMark(to.i, stepOf(0, length + stopway, step, at, origin))) },
        to
      );
    },
    focus,
  },
  player: {
    make,
    draw: (el, p, to) =>
      drawPlayer(el, as<PlayerItem>(p), { change: (step) => tell(to, () => viewMark(to.i, step)) }, to),
    focus,
    // Its clock is the page's own, and ends with it.
    leave: stopPlayer,
  },
};

const words: Partial<Record<ViewItem['tag'], (p: never) => string>> = {
  unicode: (p: ViewItem) => p.label ?? 'Unicode',
  motion: (p: ViewItem) => p.label ?? 'Motion',
  balance: (p: ViewItem) => p.label ?? 'Balance',
  counterexample: (p: ViewItem) => p.label ?? 'Counterexample',
  lineage: (p: ViewItem) => p.label ?? 'lineage',
  equation: (p: ViewItem) => p.label ?? 'equation',
  slice: (p: ViewItem) => p.label ?? 'slice',
  solid: describeSolid,
  frames: describeFrames,
  traces: (p: ViewItem) => p.label ?? 'traces',
  edits: (p: ViewItem) => p.label ?? 'edits',
  regions: (p: ViewItem) => p.label ?? 'regions',
  numberline: describeNumberline,
  strip: describeStrip,
  distribution: describeDistribution,
  code: describeCode,
  tokens: describeTokens,
  plot: describePlot,
  graph: describeGraph,
  sequence: describeSequence,
  meter: describeMeter,
  timeline: describeTimeline,
  formula: describeFormula,
  steps: describeSteps,
  map: describeMap,
  cells: describeCells,
  compass: describeCompass,
  vectors: describeVectors,
  runway: describeRunway,
  player: describePlayer,
};
/** Whether the tag is one of these. */
export const isPart = (p: ViewItem) => Object.hasOwn(words, p.tag);
/** All that one of them shows, in plain words, or nothing for any other tag. */
export function describePart(p: ViewItem): string | undefined {
  const say = Object.hasOwn(words, p.tag) ? words[p.tag] : undefined;
  return say?.(p as never);
}

/** Its sentences, where it says itself in sentences on one line: without its label and the last full stop. */
const sentences = (p: ViewItem) =>
  (describePart(p) ?? '').slice((p.label ?? '').length + 2).replace(/\.$/, '').split('. ');
/**
 * All that one of them shows, piece by piece: its lines where it says itself
 * in lines, its name and then its sentences where it says itself in
 * sentences, and for a runway its phrases, the first with its name.
 */
export function partLines(p: ViewItem): string[] {
  if (['map', 'compass', 'vectors'].includes(p.tag)) return [p.label ?? '', ...sentences(p)].filter(Boolean);
  const said = describePart(p) ?? '';
  return p.tag === 'runway' ? said.replace(/\.$/, '').split('; ') : said.split('\n');
}
/**
 * What the page worked out in one of them, which is a result as a line of
 * text is: the sum of arrows and the two parts of one, the angle between
 * arrows or needles, the parts of a wind at each runway, and what is left of
 * a runway. Include updated distribution counts, fraction labels and code notes.
 */
export function partResults(p: ViewItem): string[] {
  if (p.tag === 'distribution') return partLines(p).slice(2);
  if (p.tag === 'strip') return partLines(p).slice(p.label ? 1 : 0);
  if (p.tag === 'code' && p.notes) return p.notes.map(([, text]) => text);
  if (p.tag === 'vectors')
    return sentences(p)
      .filter((line) => /^(Sum: |Along .* and across it: |[\d.]+° between )/.test(line))
      .map((line) => line.replace(/^Sum: /, ''));
  if (p.tag === 'compass') return sentences(p).filter((line) => /^([\d.]+° between |Runway \w+: )/.test(line));
  if (p.tag !== 'runway') return [];
  const rest = runwayRemaining(as<RunwayItem>(p));
  return rest ? [rest.text + (rest.more ? ', ' + rest.more : '')] : [];
}

/**
 * What a person has set in one of them, by the name of the thing: the part,
 * the step or the place that is marked, the steps that are ticked, where the
 * handle of a plot is, where the aircraft of a map or a runway is, the needle
 * of a compass, the first arrow of `vectors`, and the step of a player.
 * Nothing for one that is only read.
 */
export function partSettings(p: ViewItem): [name: string, value: string][] {
  const mark = typeof p.mark === 'number' ? p.mark : -1;
  const said = describePart(p) ?? '';
  /** What it says after some words, to the end of that sentence. */
  const after = (start: string, end = '$') =>
    new RegExp(start + '([^\\n]*?)\\.?' + end, 'm').exec(said)?.[1] ?? '';
  if (p.tag === 'tokens' && p.scrub)
    return [[p.label ?? 'Parts', String(p.parts?.[mark]?.[0] ?? '')]];
  if (p.tag === 'sequence' && p.scrub)
    return [[p.label ?? 'Sequence', `Step ${mark + 1} of ${p.messages?.length ?? 0}`]];
  if (p.tag === 'frames' && p.scrub)
    return [[p.label ?? 'Call stack', `Frame ${mark + 1} of ${p.calls?.length ?? 0}`]];
  if (p.tag === 'steps' && p.change) {
    const done = (p.items ?? []).filter((_, i) => p.done?.[i]).map(([text]) => text);
    return [[p.label ?? 'Steps', done.join(', ') || 'none']];
  }
  if (p.tag === 'steps' && p.scrub)
    return [[p.label ?? 'Steps', `Step ${mark + 1}: ${p.items?.[mark]?.[0] ?? ''}`]];
  if (p.tag === 'numberline' && p.scrub)
    return [[p.label ?? 'Number line', String(mark) + (p.unit ? ' ' + p.unit : '')]];
  if (p.tag === 'timeline' && p.scrub)
    return [[p.label ?? 'Timeline', after('Marked at ')]];
  if (p.tag === 'graph' && p.press) {
    const marked = (p.marked ?? []).map((at) => p.nodes?.[at]?.[0] ?? '');
    return [[p.label ?? 'Graph', marked.join(', ') || 'none']];
  }
  if (p.tag === 'cells' && p.press) {
    const cells = as<CellsItem>(p).rows.flatMap(([, row]) => row);
    const marked = (Array.isArray(p.mark) ? p.mark : []).map((at) => cells[at]?.[0] || 'empty');
    return [[p.label ?? 'Cells', marked.join(', ') || 'none']];
  }
  if (p.tag === 'map' && p.drag) {
    const moved = as<MapItem>(p).places?.[p.move ?? -1]?.[0] ?? '';
    // Where it is, as the map says it: "8.5 NM from ABC on the 225 bearing".
    const where = sentences(p).find((line) => line.startsWith(moved + ' ('));
    return [[moved || p.label || 'Map', where?.slice(where.indexOf('): ') + 3) ?? '']];
  }
  if (p.tag === 'compass' && p.change) return [[p.label ?? 'Compass', sentences(p)[0]]];
  if (p.tag === 'vectors' && p.drag) {
    const [text, , length] = as<VectorsItem>(p).arrows[0];
    // Its bearing as the arrows say it, and its length unless its name has that already.
    const amount = /\d\s*[^\d\s°]/.test(text) ? '' : `, ${length}${p.unit ? ' ' + p.unit : ''}`;
    return [[p.label ?? 'Vectors', sentences(p)[0] + amount]];
  }
  if (p.tag === 'runway' && p.scrub) return [[p.label ?? 'Runway', after('Aircraft at ')]];
  if (p.tag === 'player') {
    const all = describePart(p) ?? '';
    // Without its title, which is the name of the control.
    return [[p.label ?? 'Step', all.startsWith(p.label + '. ') ? all.slice((p.label ?? '').length + 2) : all]];
  }
  if (p.tag !== 'plot') return [];
  const name = p.label ?? 'Plot';
  return [
    ...(p.scrub ? [[name, after('Marked: ')] as [string, string]] : []),
    ...(p.drag
      ? [[name + ', handle', after('A handle to move: ', '(?: Marked: |$)')] as [string, string]]
      : []),
  ];
}
