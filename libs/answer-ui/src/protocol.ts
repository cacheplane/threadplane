import * as z from 'zod';
import type { InputValue } from './api';
import { view, acceptsViewInput } from './primitives';
import { maxTotals } from './total';
import { chartBound } from './view/codes';

const revision = z.int().positive().max(32);
const label = z.string().trim().min(1).max(120);
const button = z.strictObject({
  type: z.literal('button'),
  label,
  disabled: z.boolean(),
});
// Ids start over with every guest. The place, an effect and a clock in it, stays.
export const clocks = z
  .array(
    z.strictObject({
      id: z.int().positive(),
      ms: z.int().min(50).max(60000),
      place: z.string().max(8),
    })
  )
  .max(4);
export type Clocks = z.infer<typeof clocks>;
export const atomTrace = z.strictObject({
  preview: z.literal(true).optional(),
  slots: z.int().min(0).max(16),
  formulas: z.int().min(0).max(512),
  derived: z.int().min(0).max(512),
  evaluated: z.array(z.int().min(0).max(31)).max(32),
});
export type AtomTrace = z.infer<typeof atomTrace>;
const sliderShape = z
  .strictObject({
    type: z.literal('slider'),
    label,
    min: z.int().min(-10000),
    max: z.int().max(10000),
    value: z.int(),
  })
  .refine((s) => s.min < s.max);
export const slider = sliderShape.refine(
  (s) => s.value >= s.min && s.value <= s.max
);
const selectShape = z.strictObject({
  type: z.literal('select'),
  label,
  options: z
    .array(label)
    .min(2)
    .max(12)
    .refine((values) => new Set(values).size === values.length),
  value: z.int().nonnegative(),
});
const select = selectShape.refine((s) => s.value < s.options.length);
const toggle = z.strictObject({
  type: z.literal('toggle'),
  label,
  value: z.union([z.literal(0), z.literal(1)]),
});
export const earlyControl = z.discriminatedUnion('type', [
  slider,
  select,
  toggle,
]);
export type EarlyControl = z.infer<typeof earlyControl>;
const metric = z.strictObject({
  type: z.literal('metric'),
  label,
  value: label,
});
const chart = z.strictObject({
  type: z.literal('chart'),
  kind: z.enum(['bar', 'line']),
  title: label,
  unit: z.string().trim().max(24),
  points: z
    .array(z.tuple([label, z.number().finite().min(-1e12).max(1e12)]))
    .min(2)
    .max(24),
});
export type Chart = z.infer<typeof chart>;
const table = z.strictObject({
  type: z.literal('table'),
  rows: z
    .array(z.tuple([label, label]))
    .min(1)
    .max(64),
});
const text = z.strictObject({
  type: z.literal('text'),
  value: z.string().max(1024),
});
const capability = z.string().regex(/^[a-zA-Z][a-zA-Z0-9._-]{0,63}$/);
const resource = z.strictObject({
  type: z.literal('resource'),
  name: capability,
  args: z.array(z.int().min(-10000).max(10000)).max(8),
  dependsOn: z
    .array(capability)
    .min(1)
    .max(8)
    .refine((names) => new Set(names).size === names.length)
    .optional(),
  debounceMs: z.int().min(0).max(5000),
  refreshMs: z.int().min(1000).max(3600000),
});
const command = z.strictObject({
  type: z.literal('command'),
  name: capability,
  resource: capability,
});
const timer = z.strictObject({ type: z.literal('timer'), command: capability });
const frame = z.strictObject({
  revision,
  nodes: z
    .array(
      z.discriminatedUnion('type', [
        view,
        slider,
        button,
        select,
        resource,
        command,
        timer,
        toggle,
        metric,
        chart,
        table,
        text,
      ])
    )
    .min(1)
    .max(32),
});
export const maxProgramSize = 98304;
// The source of one region or live stream. A block is no longer than the
// message that holds it, so this is answerUiLimits().messageUnits. The
// worker and the Vite config load this module without the content package,
// so the number is repeated here and a test keeps the two equal.
export const maxSourceSize = 65536;
export const appended = z.strictObject({
  revision,
  node: frame.shape.nodes.element,
});
export const program = z
  .strictObject({
    kind: z.enum(['full', 'init', 'append']),
    selective: z.literal(true).optional(),
    hooks: z.literal(true).optional(),
    atoms: z.literal(true).optional(),
    early: z.union([z.literal(true), earlyControl]).optional(),
    controlCount: z.int().min(1).max(16).optional(),
    continuation: z.string().min(1).max(maxProgramSize).optional(),
    revision,
    source: z.string().min(1).max(maxProgramSize),
  })
  .refine(
    (p) =>
      (!p.selective || p.kind === 'init') &&
      (!p.hooks || !!p.selective) &&
      (!p.atoms || !!p.hooks) &&
      (!p.early ||
        (p.revision <= 16 &&
          (p.atoms || (p.kind === 'append' && p.early !== true)))) &&
      (p.continuation
        ? !p.early &&
          p.kind === 'append' &&
          p.revision === (p.controlCount ?? 1) + 1
        : !p.controlCount) &&
      programLength(p) <= maxProgramSize &&
      (p.kind === 'full' || (p.kind === 'init') === (p.revision === 1))
  );
const scalar = z.union([
  z.number().finite(),
  z.boolean(),
  z.string().max(1024),
  z.null(),
]);
export const snapshot = z.strictObject({
  state: z.array(z.union([scalar, z.array(scalar).max(256)])).max(16),
  nodes: frame.shape.nodes,
});
const part = z.int().min(0).max(127);
const parts = z.array(z.number().min(-chartBound).max(chartBound)).min(1).max(128);
/** What the person did to charts whose parts add up to a total. See total.ts. */
export const totals = z
  .array(
    z
      .strictObject({
        node: z.int().min(0).max(31),
        title: label,
        nth: part,
        at: part,
        set: z.array(part).max(127),
        base: parts,
        last: parts,
      })
      .refine(
        ({ at, set, base, last }) =>
          base.length === last.length &&
          [at, ...set].every((i) => i < last.length) &&
          new Set([at, ...set]).size === set.length + 1
      )
  )
  .max(maxTotals.charts);
export type Totals = z.infer<typeof totals>;
export const checkpoint = z
  .strictObject({
    version: z.literal(1),
    revision,
    state: snapshot.shape.state,
    // Beside the state, where no program can reach it.
    totals: totals.optional(),
  })
  .refine((mark) => (mark.totals ?? []).every((m) => m.node < mark.revision));
export type Checkpoint = z.infer<typeof checkpoint>;
export type Frame = z.infer<typeof frame>;
export type Program = z.infer<typeof program>;
/** Keep the streaming decoder and local compiler on the same public wire format. */
export function publicProgram(p: Program): import('./language.js').Program {
  const { revision, source, hooks, atoms, early, continuation } = p;
  if (p.kind === 'init' && p.selective)
    return {
      kind: 'init',
      selective: true,
      revision,
      source,
      ...(hooks ? { hooks } : {}),
      ...(atoms ? { atoms } : {}),
      ...(early ? { early } : {}),
    };
  if (p.kind === 'append')
    return {
      kind: 'append',
      revision,
      source,
      ...(early && early !== true ? { early } : {}),
      ...(p.controlCount ? { controlCount: p.controlCount } : {}),
      ...(continuation ? { continuation } : {}),
    };
  throw Error('Unexpected program');
}
export function programLength(p: {
  source: string;
  continuation?: string;
  early?: true | EarlyControl;
}) {
  return (
    p.source.length +
    (p.continuation?.length ?? 0) +
    (typeof p.early === 'object' ? JSON.stringify(p.early).length : 0)
  );
}
/** Consecutive declarations must end with exactly one complete hook. */
export function validTransition(previous: Program | undefined, next: Program) {
  if (!previous) return next.revision === 1;
  if (previous.early === true) return !!next.continuation && !next.controlCount;
  if (previous.early)
    return (
      next.controlCount === previous.revision || typeof next.early === 'object'
    );
  return !next.continuation && !next.early;
}
const edits = {
  indices: z.array(z.int().min(0).max(31)).max(32),
  nodes: z.array(frame.shape.nodes.element).max(32),
};
// Only the worker may inspect a candidate before validating the value against
// its new domain. Frames and worker replies always require valid values.
export const candidateUpdate = z.strictObject({
  state: snapshot.shape.state,
  indices: edits.indices,
  nodes: z
    .array(
      z.discriminatedUnion('type', [
        view,
        sliderShape,
        button,
        selectShape,
        resource,
        command,
        timer,
        toggle,
        metric,
        chart,
        table,
        text,
      ])
    )
    .max(32),
});
export const rejection = z.strictObject({
  type: z.literal('rejected'),
  revision,
  index: edits.indices.element,
  // The control to change first, when one is known to stand in the way.
  conflictIndex: edits.indices.element.optional(),
});
export type Rejection = z.infer<typeof rejection>;
/** A tick that could not be drawn. The host lets its clock stand still. */
export const stall = z.strictObject({ type: z.literal('stalled'), revision });
export type Stall = z.infer<typeof stall>;
export const update = z.strictObject({ revision, ...edits });
export type Update = z.infer<typeof update>;

export function mergeUpdate(previous: Frame, patch: Update): Frame {
  if (
    previous.revision !== patch.revision ||
    patch.nodes.length !== patch.indices.length
  )
    throw Error('Invalid update');
  if (!patch.indices.length) return previous;
  const nodes = previous.nodes.slice();
  let last = -1;
  for (const [i, index] of patch.indices.entries()) {
    const node = patch.nodes[i];
    if (index <= last || nodes[index]?.type !== node.type)
      throw Error('Invalid update target');
    nodes[index] = node;
    last = index;
  }
  return { revision: previous.revision, nodes };
}
type Node = Frame['nodes'][number];

// One numeric channel carries slider values, zero-based choices and 0/1 toggles.
// Only a text field sends something else.
export function acceptsInput(
  node: Node | undefined,
  value: InputValue
): boolean {
  if (typeof value === 'object')
    return !!value && node?.type === 'view' && acceptsViewInput(node.items, value);
  if (!Number.isSafeInteger(value)) return false;
  switch (node?.type) {
    case 'view': {
      return acceptsViewInput(node.items, value);
    }
    case 'button':
      return !node.disabled && value === 1;
    case 'slider':
      return value >= node.min && value <= node.max;
    case 'select':
      return value >= 0 && value < node.options.length;
    case 'toggle':
      return value === 0 || value === 1;
    default:
      return false;
  }
}

export function sameControl(before: Node | undefined, after: Node | undefined) {
  if (
    !before ||
    !after ||
    !('label' in before) ||
    !('label' in after) ||
    before.label !== after.label
  )
    return false;
  switch (before.type) {
    case 'slider':
      return (
        after.type === 'slider' &&
        before.min === after.min &&
        before.max === after.max
      );
    case 'select':
      return (
        after.type === 'select' &&
        before.options.length === after.options.length &&
        before.options.every((v, i) => v === after.options[i])
      );
    case 'toggle':
      return after.type === 'toggle';
    default:
      return false;
  }
}
export function validateFrame(data: unknown): Frame {
  return frame.parse(data);
}
