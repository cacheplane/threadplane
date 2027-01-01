import { answerUiLimits } from '@threadplane/content/messages';
import { fine, grain, stepBase } from '../src/view/codes.js';
import {
  createControlEvidence,
  revisionOf,
  type ControlEvidence,
} from './control-evidence.mts';
import { readReply } from './reply.js';

type Numeric = Extract<ControlEvidence['controls'][number], { kind: 'number' }>;
type Extension =
  | 'preserved'
  | 'unsupported'
  | 'control'
  | 'selection'
  | 'range'
  | 'grid'
  | 'unchanged';

function single(evidence?: ControlEvidence) {
  const controls = evidence?.controls;
  if (
    !evidence?.otherInteractions &&
    controls?.length === 1 &&
    controls[0].kind === 'number'
  )
    return controls[0];
  return undefined;
}

function sameGrid(a: Numeric, b: Numeric) {
  return a.min === b.min && a.max === b.max && a.step === b.step;
}

function covers(before: Numeric, after: Numeric) {
  // Use exact integer ticks at the resolution of the view input channel.
  // Outside the fine range only whole-number grids are guaranteed to travel.
  const scale =
    Math.max(Math.abs(after.min), Math.abs(after.max)) > fine ? 1 : grain;
  const ticks = (n: number) => Math.round(n * scale);
  const step = ticks(after.step);
  const base = ticks(stepBase(after.min));
  const points = [before.min, before.max, before.value, after.min, after.max];
  // Align the origin and the stride to preserve every intermediate stop.
  // Check the maximum separately since the host can accept an off-grid end.
  return (
    [...points, before.step, after.step].every((n) => ticks(n) / scale === n) &&
    ticks(before.step) % step === 0 &&
    points.every((n) => (ticks(n) - base) % step === 0)
  );
}

/** Offline check for a single numeric extension. This tests preservation
 * and actual expansion. It cannot infer a requested target from prose. */
export async function createControlExtensionVerifier() {
  const project = await createControlEvidence();
  return (previous: ControlEvidence, content: string): Extension => {
    const before = single(previous);
    if (
      !before ||
      ![before.min, before.max, before.step, before.value].every(
        Number.isFinite
      ) ||
      before.step <= 0 ||
      before.min >= before.max ||
      before.value < before.min ||
      before.value > before.max
    )
      return 'unsupported';
    if (content.length > answerUiLimits().messageUnits) return 'control';
    const blocks = readReply(content).parts.filter(
      (p) => p.type === 'answer-ui'
    );
    if (blocks.length !== 1) return 'control';
    const reply = { id: 'generated', content };
    const origin = {
      message: reply.id,
      revision: revisionOf(content),
      block: 0,
    };
    const read = (value?: number) => {
      const controls =
        value === undefined ? [] : [{ label: before.label, value }];
      return single(
        project(reply, { ...origin, controls }, { requireFixedControl: true })
      );
    };
    const after = read();
    if (!after || after.label !== before.label) return 'control';
    if (after.value !== before.value) return 'selection';
    if (after.min > before.min || after.max < before.max) return 'range';
    if (!covers(before, after)) return 'grid';
    if (sameGrid(before, after)) return 'unchanged';
    const ends = [before.min, before.max, after.min, after.max];
    for (const value of new Set(ends)) {
      if (value === after.value) continue;
      const moved = read(value);
      if (!moved || !sameGrid(moved, after)) return 'control';
    }
    return 'preserved';
  };
}
