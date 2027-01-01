import { createControlEvidence } from './control-evidence.js';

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
