import * as z from 'zod';
import type { InputValue, ViewItem } from '../api';
import { chartValue, stepCount } from '../view/codes';
import { checkCode, codeAttributes, codeFields, codeGuest } from './code';
import { checkFormula, formulaAttributes, formulaFields, formulaGuest } from './formula';
import { checkGraph, graphAttributes, graphFields, graphGuest } from './graph';
import { checkMeter, meterAttributes, meterFields, meterGuest } from './meter';
import { checkPlot, plotAttributes, plotBase, plotFields, plotGuest } from './plot';
import { checkSequence, sequenceAttributes, sequenceFields, sequenceGuest } from './sequence';
import { checkSteps, stepsAttributes, stepsFields, stepsGuest } from './steps';
import { checkTimeline, timelineAttributes, timelineFields, timelineGuest } from './timeline';
import { checkTokens, tokensAttributes, tokensFields, tokensGuest } from './tokens';

// The tags with a file of their own in this folder, named once for the
// compiler, the guest and the frame validator. Each is one item that holds
// nothing else. To add one, import it and give it a line in each list.

/** Every prop a model may write on each of them, with the names of its habits. */
export const partAttributes: Record<string, readonly string[]> = {
  code: codeAttributes,
  tokens: tokensAttributes,
  plot: plotAttributes,
  graph: graphAttributes,
  sequence: sequenceAttributes,
  meter: meterAttributes,
  timeline: timelineAttributes,
  formula: formulaAttributes,
  steps: stepsAttributes,
};
export const partTags = Object.keys(partAttributes) as [PartTag, ...PartTag[]];
export type PartTag =
  | 'code'
  | 'tokens'
  | 'plot'
  | 'graph'
  | 'sequence'
  | 'meter'
  | 'timeline'
  | 'formula'
  | 'steps';

const depth = z.int().min(0).max(8);
// What these share with the items that were there before them.
const label = z.string().trim().min(1).max(120).optional();
const place = z.int().min(0).max(127).optional();
const on = z.literal(true).optional();
const one = <T extends string, F extends z.ZodRawShape>(tag: T, fields: F) =>
  z.strictObject({ tag: z.literal(tag), depth, ...fields });

/**
 * What a frame may hold for each tag: its own fields and no other. A field
 * with one name can have another form on another tag, such as `mark`, which
 * is a place in most and a list of lines in a listing.
 */
export const partItems = [
  one('code', codeFields),
  one('tokens', tokensFields),
  one('plot', plotFields),
  one('graph', { label, press: on, ...graphFields }),
  one('sequence', { label, mark: place, scrub: on, ...sequenceFields }),
  one('meter', meterFields),
  one('timeline', timelineFields),
  one('formula', { label, mark: place, ...formulaFields }),
  one('steps', { label, mark: place, scrub: on, change: on, ...stepsFields }),
] as const;

/* eslint-disable @typescript-eslint/no-explicit-any -- each check has the item of its own tag */
/** What the form of the fields cannot say. Each gives the reason, or nothing. */
export const partChecks: Record<string, (p: any) => string | undefined> = {
  code: checkCode,
  tokens: checkTokens,
  plot: checkPlot,
  graph: checkGraph,
  sequence: checkSequence,
  meter: checkMeter,
  timeline: checkTimeline,
  formula: checkFormula,
  steps: checkSteps,
};
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Whether a person can have sent this for the item. A mark, a node and a step
 * travel as the value of a chart at place 0. A tick of a list of steps is the
 * step and 0 or 1. The handle of a plot is place 1.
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
    case 'graph':
      return !!p.press && within(p.nodes);
    case 'steps':
      return p.change
        ? at < (p.items?.length ?? 0) && value < 2
        : !!p.scrub && within(p.items);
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
    default:
      return false;
  }
}

/**
 * The guest side, as the text of one record: for each tag, what turns the
 * props a model wrote into the fields of its item. Each is called with the
 * props, the children and the handlers, and gives back what the host calls
 * when a person uses the item, or nothing.
 */
export const partGuests = `{
code:${codeGuest},
tokens:${tokensGuest},
plot:${plotGuest},
graph:${graphGuest},
sequence:${sequenceGuest},
meter:${meterGuest},
timeline:${timelineGuest},
formula:${formulaGuest},
steps:${stepsGuest}
}`;
