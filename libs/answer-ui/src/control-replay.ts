import { answerUiLimits } from '@threadplane/content/messages';
import { createHash } from 'node:crypto';
import { scoreControlDefaults } from './control-defaults.js';
import { createControlEvidence } from './control-evidence.js';
import { preservesControlRange } from './control-range.js';

export interface ControlClaim {
  message: string;
  revision: string;
  block: number;
  controls: {
    label: string;
    value: string | number | boolean;
    saidSince?: 0;
  }[];
}

export interface ControlReadings {
  controls: (
    | {
        label: string;
        kind: 'number';
        min: number;
        max: number;
        step: number;
        value: number;
      }
    | { label: string; kind: 'choice'; options: string[]; value: string }
    | { label: string; kind: 'toggle'; value: boolean }
  )[];
  outputs: { label: string; value: string }[];
  otherInteractions?: true;
}

/** Server-side replay of a verified claim against one completed answer.
 * The receiver is responsible for consent, source identity and lineage.
 * Create once and reuse. Each projection opens a fresh isolated guest. */
export async function createControlReplay(): Promise<
  (
    previous: { id: string; content: string },
    claim: ControlClaim
  ) => ControlReadings | undefined
> {
  return createControlEvidence();
}

type Setting = Pick<ControlClaim['controls'][number], 'label' | 'value'>;

/** Local expectations supplied by the host, never inferred from a request. */
export interface ControlExpectations {
  /** Defaults to every previous control. Select a subset for a replacement. */
  retain?: readonly string[];
  /** Explicit new starting values for retained controls. */
  set?: readonly Setting[];
  /** Declare every new control with its exact or permitted starting values. */
  added?: readonly (
    | Setting
    | { label: string; allowed: readonly Setting['value'][] }
  )[];
  /** Each edit starts from the unmodified reply. Name a measured output that
   * must change and optionally specify its exact resulting value. */
  probes?: readonly (Setting & {
    output: string;
    expected?: string | number;
  })[];
}

export interface ControlContinuity {
  preserved: boolean;
  ranges: boolean;
  defaults: boolean;
  updates: boolean;
  pass: boolean;
}

function measurement(readings: ControlReadings, label: string) {
  const matches = readings.outputs.filter((item) => item.label === label);
  return matches.length === 1 ? matches[0].value : undefined;
}

/** Optional server-side check of a follow-up against verified readings.
 * Returns undefined for unsupported answers, including indirect controls.
 * No provider calls, corrections or decisions about delivery. */
export async function createControlContinuityCheck(): Promise<
  (
    previous: ControlReadings,
    content: string,
    expectations?: ControlExpectations
  ) => ControlContinuity | undefined
> {
  const project = await createControlEvidence();
  return (previous, content, expectations = {}) => {
    const prior = new Map(
      previous.controls.map((field) => [field.label, field])
    );
    if (
      previous.otherInteractions ||
      !prior.size ||
      prior.size !== previous.controls.length ||
      content.length > answerUiLimits().messageUnits
    )
      return;
    const {
      retain = [...prior.keys()],
      set = [],
      added = [],
      probes = [],
    } = expectations;
    const overrides = new Map(set.map((item) => [item.label, item]));
    if (
      !retain.length ||
      new Set(retain).size !== retain.length ||
      retain.some((label) => !prior.has(label)) ||
      overrides.size !== set.length ||
      set.some(({ label }) => !retain.includes(label)) ||
      new Set(added.map((item) => item.label)).size !== added.length ||
      added.some(({ label }) => prior.has(label) || !label.trim()) ||
      probes.length > 16
    )
      throw TypeError('Invalid control expectations');
    const reply = { id: 'follow-up', content };
    const origin = {
      message: reply.id,
      revision: createHash('sha256').update(content).digest('hex'),
      block: 0,
    };
    const read = (controls: Setting[]) =>
      project(reply, { ...origin, controls }, { requireFixedControl: true });

    // Replay no edits until the generated seed has been checked. A corrective
    // edit here would conceal a reset in the answer the person actually sees.
    const initial = read([]);
    if (!initial) return;
    const retained = previous.controls.filter(({ label }) =>
      retain.includes(label)
    );
    const values = scoreControlDefaults(
      retained.map((field) => overrides.get(field.label) ?? field),
      added,
      initial.controls
    );
    const ranges = retained.every((field) =>
      initial.controls.some((next) => preservesControlRange(field, next))
    );
    const updates = probes.every(({ label, value, output, expected }) => {
      const before = measurement(initial, output);
      const target = initial.controls.find((field) => field.label === label);
      if (before === undefined || !target || target.value === value)
        return false;
      const moved = read(
        initial.controls.map((field) => ({
          label: field.label,
          value: field.label === label ? value : field.value,
        }))
      );
      const after = moved && measurement(moved, output);
      return (
        after !== undefined &&
        after !== before &&
        (expected === undefined || after === String(expected))
      );
    });
    return {
      ...values,
      ranges,
      updates,
      pass: values.pass && ranges && updates,
    };
  };
}
