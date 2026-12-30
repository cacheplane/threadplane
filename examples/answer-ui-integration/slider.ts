import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AnswerUiControlSnapshot } from '@threadplane/core';

export const digest = (value: string | number) =>
  createHash('sha256').update(String(value)).digest('hex');
export const slider = readFileSync(
  'examples/answer-ui-integration/slider.md',
  'utf8'
).trimEnd();
export const revision = digest(slider);

// The SDK-only fault cases supply this shape directly. Browser cases compare
// it to the payload produced independently by each mounted Chat renderer.
export function capture(
  message: string,
  value: number
): AnswerUiControlSnapshot {
  return {
    rendered: { message, controls: ['number'], changed: true },
    settings: [
      {
        message,
        block: 0,
        controls: [{ label: 'Samples', value, saidSince: 0 }],
      },
    ],
  };
}
