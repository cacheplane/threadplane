import * as z from 'zod';
import { editsGuest, localFields, localGuest, type LocalTag } from './local';
import type { InputValue, ViewItem } from '../api';
import { chartValue, stepCount } from '../view/codes';
import { acceptsCellsPress, cellsAttributes, cellsFields, cellsGuest, checkCells } from './cells';
import { checkCode, codeAttributes, codeFields, codeGuest } from './code';
import { acceptsCompassTurn, checkCompass, compassAttributes, compassFields, compassGuest } from './compass';
import { checkFormula, formulaAttributes, formulaFields, formulaGuest } from './formula';
import { checkFrames, framesAttributes, framesFields, framesGuest } from './frames';
import { checkGraph, graphAttributes, graphFields, graphGuest } from './graph';
import { acceptsMapMove, checkMap, mapAttributes, mapFields, mapGuest } from './map';
import { checkMeter, meterAttributes, meterFields, meterGuest } from './meter';
import { checkNumberline, numberlineAttributes, numberlineFields, numberlineGuest } from './numberline';
import { checkStrip, stripAttributes, stripFields, stripGuest } from './strip';
import { checkDistribution, distributionAttributes, distributionFields, distributionGuest } from './distribution';
import { acceptsPlayerStep, checkPlayer, playerAttributes, playerFields, playerGuest } from './player';
import { checkPlot, plotAttributes, plotBase, plotFields, plotGuest } from './plot';
import { acceptsRunwayMark, checkRunway, runwayAttributes, runwayFields, runwayGuest } from './runway';
import { checkSequence, sequenceAttributes, sequenceFields, sequenceGuest } from './sequence';
import { checkSteps, stepsAttributes, stepsFields, stepsGuest } from './steps';
import { checkTimeline, timelineAttributes, timelineFields, timelineGuest } from './timeline';
import { checkTokens, tokensAttributes, tokensFields, tokensGuest } from './tokens';
import { acceptsVectorsMove, checkVectors, vectorsAttributes, vectorsFields, vectorsGuest } from './vectors';

// The tags with a file of their own in this folder, named once for the
// compiler, the guest and the frame validator. Each is one item that holds
// nothing else. To add one, import it and give it a line in each list.

/** Every prop a model may write on each of them, with the names of its habits. */
export const partAttributes: Record<string, readonly string[]> = {
  ...Object.fromEntries(Object.entries(localFields).map(([tag, fields]) => [tag, ['label', ...Object.keys(fields)]])),
  code: codeAttributes,
  frames: framesAttributes,
  tokens: tokensAttributes,
  plot: plotAttributes,
  graph: graphAttributes,
  sequence: sequenceAttributes,
  meter: meterAttributes,
  timeline: timelineAttributes,
  formula: formulaAttributes,
  steps: stepsAttributes,
  map: mapAttributes,
  cells: cellsAttributes,
  compass: compassAttributes,
  vectors: vectorsAttributes,
  runway: runwayAttributes,
  player: playerAttributes,
  numberline: numberlineAttributes,
  strip: stripAttributes,
  distribution: distributionAttributes,
};
export const partTags = Object.keys(partAttributes) as [PartTag, ...PartTag[]];
export type PartTag =
  | LocalTag
  | 'code'
  | 'frames'
  | 'tokens'
  | 'plot'
  | 'graph'
  | 'sequence'
  | 'meter'
  | 'timeline'
  | 'formula'
  | 'steps'
  | 'map'
  | 'cells'
  | 'compass'
  | 'vectors'
  | 'runway'
  | 'player'
  | 'numberline'
  | 'strip'
  | 'distribution';

const depth = z.int().min(0).max(8);
// What these share with the items that were there before them.
const label = z.string().trim().min(1).max(120).optional();
const place = z.int().min(0).max(127).optional();
const on = z.literal(true).optional();
const one = <T extends string, F extends z.ZodRawShape>(tag: T, fields: F) =>
  z.strictObject({ tag: z.literal(tag), depth, ...fields });
/** The frame validator has checked an item against the fields of its own tag, so here it is read as the item of its file. */
const as = <T>(p: ViewItem) => p as unknown as T;

/**
 * What a frame may hold for each tag: its own fields and no other. A field
 * with one name can have another form on another tag, such as `mark`, which
 * is a place in most and a list of lines in a listing.
 */
export const partItems = [
  one('lineage', { label, ...localFields.lineage }),
  one('equation', { label, ...localFields.equation }),
  one('traces', { label, ...localFields.traces }),
  one('edits', { label, ...localFields.edits }),
  one('regions', { label, ...localFields.regions }),
  one('slice', { label, ...localFields.slice }),
  one('solid', { label, ...localFields.solid }),
  one('counterexample', { label, ...localFields.counterexample }),
  one('unicode', { label, ...localFields.unicode }),
  one('motion', { label, ...localFields.motion }),
  one('balance', { label, ...localFields.balance }),
  one('code', codeFields),
  one('frames', { label, mark: place, scrub: on, ...framesFields }),
  one('tokens', tokensFields),
  one('plot', plotFields),
  one('graph', { label, press: on, ...graphFields }),
  one('sequence', { label, mark: place, scrub: on, ...sequenceFields }),
  one('meter', meterFields),
  one('timeline', timelineFields),
  one('formula', { label, mark: place, ...formulaFields }),
  one('steps', { label, mark: place, scrub: on, change: on, ...stepsFields }),
  one('map', mapFields),
  one('cells', cellsFields),
  one('compass', compassFields),
  one('vectors', vectorsFields),
  one('runway', runwayFields),
  one('player', playerFields),
  one('numberline', numberlineFields),
  one('strip', stripFields),
  one('distribution', distributionFields),
] as const;

/* eslint-disable @typescript-eslint/no-explicit-any -- each check has the item of its own tag */
/** What the form of the fields cannot say. Each gives the reason, or nothing. */
export const partChecks: Record<string, (p: any) => string | undefined> = {
  ...Object.fromEntries(Object.keys(localFields).map(tag => [tag, () => undefined])),
  balance: ({ solveFor, terms }: ViewItem) =>
    solveFor !== undefined && !terms?.some(([name]) => name === solveFor)
      ? 'balance: solveFor must name a term'
      : undefined,
  counterexample: ({ sample, length = 3 }) =>
    sample && sample.length > length ? 'counterexample: sample exceeds search length' : undefined,
  edits: ({ original, source }) =>
    (original == null) === (source == null)
      ? 'edits: provide one original or source'
      : undefined,
  traces: ({ before, after }) =>
    typeof before !== typeof after ? 'traces: use two recordings or two samples' : undefined,
  code: checkCode,
  frames: checkFrames,
  tokens: checkTokens,
  plot: checkPlot,
  graph: checkGraph,
  sequence: checkSequence,
  meter: checkMeter,
  timeline: checkTimeline,
  formula: checkFormula,
  steps: checkSteps,
  map: checkMap,
  cells: checkCells,
  compass: checkCompass,
  vectors: checkVectors,
  runway: checkRunway,
  player: checkPlayer,
  numberline: checkNumberline,
  strip: checkStrip,
  distribution: checkDistribution,
};
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Whether a person can have sent this for the item. A mark, a node, a cell
 * and a step travel as the value of a chart at place 0: so do the needle of
 * a compass, the aircraft on a runway and the step of a player, each as the
 * number of its step. A tick of a list of steps is the step and 0 or 1. The
 * handle of a plot is place 1, and so are the head of an arrow of `vectors`
 * and the aircraft of a `map`: two numbers of steps as one.
 */
export function acceptsPartInput(p: ViewItem, code: InputValue): boolean {
  // Nothing here is pressed as a button is, typed in, or dragged by its shape.
  if (typeof code !== 'number' || code > 0) return false;
  const [at, value] = chartValue(code);
  if (!Number.isInteger(value) || value < 0) return false;
  const within = (list?: readonly unknown[]) => !at && value < (list?.length ?? 0);
  switch (p.tag) {
    case 'tokens':
      // A part without a meaning is a separator, and no button.
      return !!p.scrub && within(p.parts) && !!p.parts?.[value]?.[1];
    case 'sequence':
      return !!p.scrub && within(p.messages);
    case 'frames':
      return !!p.scrub && within(p.calls);
    case 'graph':
      return !!p.press && within(p.nodes);
    case 'steps':
      return p.change
        ? at < (p.items?.length ?? 0) && value < 2
        : !!p.scrub && within(p.items);
    case 'numberline':
    case 'timeline':
      return (
        !!p.scrub &&
        !at &&
        value <= stepCount(p.min ?? 0, p.max ?? 0, p.step ?? 0)
      );
    case 'plot': {
      const { slide, grid } = p;
      if (!at) return !!p.scrub && !!slide && value <= slide[2];
      return (
        at === 1 &&
        !!p.drag &&
        !!grid &&
        value % plotBase <= grid[2] &&
        Math.floor(value / plotBase) <= grid[5]
      );
    }
    case 'cells':
      return !at && acceptsCellsPress(as(p), value);
    case 'compass':
      return !at && acceptsCompassTurn(as(p), value);
    case 'runway':
      return !at && acceptsRunwayMark(as(p), value);
    case 'player':
      return !at && acceptsPlayerStep(as(p), value);
    case 'map':
      return at === 1 && acceptsMapMove(as(p), value);
    case 'vectors':
      return at === 1 && acceptsVectorsMove(as(p), value);
    default:
      return false;
  }
}

/**
 * The guest side, as text: for each tag, what turns the props a model wrote
 * into the fields of its item. Each is called with the props, the children
 * and the handlers, and gives back what the host calls when a person uses the
 * item, or nothing. Only the worker evaluates it. The texts are marked as
 * pure where they are written, so that a bundler leaves them out of the page.
 */
export const partGuests: Readonly<Record<PartTag, string>> = {
  lineage: localGuest,
  equation: localGuest,
  traces: localGuest,
  edits: editsGuest,
  regions: localGuest,
  slice: localGuest,
  solid: localGuest,
  counterexample: localGuest,
  unicode: localGuest,
  motion: localGuest,
  balance: localGuest,
  code: codeGuest,
  frames: framesGuest,
  tokens: tokensGuest,
  plot: plotGuest,
  graph: graphGuest,
  sequence: sequenceGuest,
  meter: meterGuest,
  timeline: timelineGuest,
  formula: formulaGuest,
  steps: stepsGuest,
  map: mapGuest,
  cells: cellsGuest,
  compass: compassGuest,
  vectors: vectorsGuest,
  runway: runwayGuest,
  player: playerGuest,
  numberline: numberlineGuest,
  strip: stripGuest,
  distribution: distributionGuest,
};
