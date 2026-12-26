import type { ViewItem } from '../api.js';
import { describeCode, drawCode, type CodeItem } from './code.js';
import { codeStyles } from './code-styles.js';
import { stepOf, viewChart, viewHandle, viewMark } from './codes.js';
import { describeFormula, drawFormula, type FormulaItem } from './formula.js';
import { formulaStyles } from './formula-styles.js';
import { describeGraph, drawGraph, type GraphItem } from './graph.js';
import { graphStyles } from './graph-styles.js';
import { describeMeter, drawMeter, type MeterItem } from './meter.js';
import { meterStyles } from './meter-styles.js';
import type { Drawing, Part } from './part.js';
import { describePlot, drawPlot, type PlotItem } from './plot.js';
import { plotStyles } from './plot-styles.js';
import { describeSequence, drawSequence, type SequenceItem } from './sequence.js';
import { sequenceStyles } from './sequence-styles.js';
import { describeSteps, drawSteps, type StepsItem } from './steps.js';
import { stepsStyles } from './steps-styles.js';
import { describeTimeline, drawTimeline, type TimelineItem } from './timeline.js';
import { timelineStyles } from './timeline-styles.js';
import { describeTokens, drawTokens, type TokensItem } from './tokens.js';
import { tokensStyles } from './tokens-styles.js';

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
 * node or a step as `viewMark`, a tick as `viewChart`, and the handle of a
 * plot as `viewHandle`.
 */
export const tagParts: Partial<Record<ViewItem['tag'], Part>> = {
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
};

/** Their looks, to go after the rules for buttons. */
export const tagStyles = [
  codeStyles,
  tokensStyles,
  plotStyles,
  graphStyles,
  sequenceStyles,
  meterStyles,
  timelineStyles,
  formulaStyles,
  stepsStyles,
].join('');

const words: Partial<Record<ViewItem['tag'], (p: never) => string>> = {
  code: describeCode,
  tokens: describeTokens,
  plot: describePlot,
  graph: describeGraph,
  sequence: describeSequence,
  meter: describeMeter,
  timeline: describeTimeline,
  formula: describeFormula,
  steps: describeSteps,
};
/** Whether the tag is one of these. */
export const isPart = (p: ViewItem) => Object.hasOwn(words, p.tag);
/** All that one of them shows, in plain words, or nothing for any other tag. */
export function describePart(p: ViewItem): string | undefined {
  const say = Object.hasOwn(words, p.tag) ? words[p.tag] : undefined;
  return say?.(p as never);
}

/**
 * What a person has set in one of them, by the name of the thing: the part,
 * the step or the place that is marked, the steps that are ticked, and where
 * the handle of a plot is. Nothing for one that is only read.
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
  if (p.tag === 'steps' && p.change) {
    const done = (p.items ?? []).filter((_, i) => p.done?.[i]).map(([text]) => text);
    return [[p.label ?? 'Steps', done.join(', ') || 'none']];
  }
  if (p.tag === 'steps' && p.scrub)
    return [[p.label ?? 'Steps', `Step ${mark + 1}: ${p.items?.[mark]?.[0] ?? ''}`]];
  if (p.tag === 'timeline' && p.scrub)
    return [[p.label ?? 'Timeline', after('Marked at ')]];
  if (p.tag === 'graph' && p.press) {
    const marked = (p.marked ?? []).map((at) => p.nodes?.[at]?.[0] ?? '');
    return [[p.label ?? 'Graph', marked.join(', ') || 'none']];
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
