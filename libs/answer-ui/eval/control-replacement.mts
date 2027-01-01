import { answerUiLimits } from '@threadplane/content/messages';
import { bound, fine, grain } from '../src/view/codes.js';
import {
  createControlDisplayCheck,
  revisionOf,
  type ControlEvidence,
} from './control-evidence.mts';
import { readReply } from './reply.js';

type Numeric = Extract<ControlEvidence['controls'][number], { kind: 'number' }>;

// Replay every stop or decline the check. Integer ticks keep decimal grids
// exact, and the input channel also accepts a maximum between grid points.
function domain({ min, max, step, value }: Numeric) {
  if (min <= -bound || max >= bound || min >= max || step <= 0) return;
  const scale = Math.max(Math.abs(min), Math.abs(max)) > fine ? 1 : grain;
  const ticks = (n: number) => Math.round(n * scale);
  if (
    ![min, max, step].every(
      (n) => Number.isSafeInteger(ticks(n)) && ticks(n) / scale === n
    )
  )
    return;
  const start = ticks(min);
  const stride = ticks(step);
  const count = Math.ceil((ticks(max) - start) / stride);
  // Each projection opens a fresh guest. Bound the total work per fixture.
  if (count + 1 > 128) return;
  const stops = Array.from(
    { length: count },
    (_, i) => (start + i * stride) / scale
  );
  stops.push(max);
  if (!stops.includes(value)) return;
  return [value, ...stops.filter((stop) => stop !== value)];
}

/** Offline check for replacing the result of a single numeric control.
 * The fixture supplies the requested label and exact displayed measurement.
 * A changed calculation can keep the previous label. */
export async function createControlReplacementVerifier() {
  const check = await createControlDisplayCheck();
  return (
    previous: ControlEvidence,
    content: string,
    expected: { label: string; value: (setting: number) => string | number }
  ) => {
    const [before] = previous.controls;
    if (
      previous.otherInteractions ||
      previous.controls.length !== 1 ||
      before.kind !== 'number'
    )
      return 'unsupported';
    const values = domain(before);
    if (!values) return 'unsupported';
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
    for (const value of values) {
      // Inspect the authored seed without first correcting it with a replay.
      const controls =
        value === before.value ? [] : [{ label: before.label, value }];
      const state = check(
        reply,
        { ...origin, controls },
        { label: expected.label, value: String(expected.value(value)) }
      );
      const field = state?.controls[0];
      if (
        !state ||
        state.controls.length !== 1 ||
        field?.kind !== 'number' ||
        field.label !== before.label
      )
        return 'control';
      if (field.value !== value) return 'selection';
      if (
        field.min !== before.min ||
        field.max !== before.max ||
        field.step !== before.step
      )
        return 'grid';
      if (state.display !== 'match') return state.display;
    }
    return 'replaced';
  };
}
