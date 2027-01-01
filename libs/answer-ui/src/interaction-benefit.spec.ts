import { expect, test } from 'vitest';
import {
  interactionTrial,
  withFormat,
  withInteractionBenefit,
} from '../eval/interaction-benefit.mjs';

const trial = interactionTrial();
const benefit = {
  change: 'Move zero to another index',
  observe: 'The partial sum changes',
};

test('extending a control keeps the selection, both endpoints and all intervening settings', () => {
  const { uncued } = trial.prepare({
    subject: 'math',
    answerUi: null,
    benefit,
  });
  const extended = withFormat(uncued, 'extend');
  expect(extended.instructions).toContain('extends the existing control');
  expect(extended.instructions).toContain('label, selection and full range');
  expect(extended.instructions).toContain('uniform step in original units');
  expect(extended.instructions).toContain('all old and requested values');
  expect(extended.diagnostics.instructionBytes).toBe(
    Buffer.byteLength(extended.instructions)
  );
});

test('a capability proposal and the usefulness of an example vary independently', () => {
  for (const capabilities of [[], ['execution']]) {
    const answerUi = { capabilities };
    const response = trial.prepare({ subject: 'code', answerUi, benefit });
    const without = trial.prepare({ subject: 'code', answerUi, benefit: null });
    expect(without.combined).toBe(without.uncued);
    expect(response.uncued).toEqual(without.uncued);
    expect(response.combined.capabilities).toEqual(capabilities);
    expect(response.combined.diagnostics).toMatchObject({
      selectionCalls: 0,
      instructionBytes: Buffer.byteLength(response.combined.instructions),
    });
    expect(response.combined.instructions).toContain(
      'Include a working example'
    );
    expect(response.combined.instructions.length).toBeLessThan(
      response.uncued.instructions.length
    );
  }
});

test('an unknown group cannot trigger routing by subject', () => {
  const raw = {
    subject: 'code',
    benefit,
    answerUi: { capabilities: ['made-up'] },
  };
  const { combined } = trial.prepare(raw);
  expect(combined.capabilities).toEqual([]);
  expect(combined.diagnostics.rejections).toEqual(['unknown']);
  expect(combined.instructions).toBe(
    trial.prepare({ ...raw, subject: 'other', answerUi: null }).combined
      .instructions
  );
});

test('the writer receives only a fixed cue, never the planner’s text', () => {
  const prepared = trial.prepare({
    subject: 'planner-only subject',
    answerUi: { capabilities: ['execution'] },
    benefit,
  }).combined;
  for (const phrase of [
    'planner-only subject',
    benefit.change,
    benefit.observe,
  ])
    expect(prepared.instructions).not.toContain(phrase);
});

test('a blank proposal preserves the default instruction and a changed catalog invalidates the trial', () => {
  const result = trial.prepare({
    subject: 'code',
    answerUi: null,
    benefit: { ...benefit, change: ' ' },
  });
  expect(result.combined).toBe(result.uncued);
  expect(() =>
    withInteractionBenefit(
      { ...result.uncued, diagnostics: { ...result.uncued.diagnostics, digest: 'stale' } },
      true
    )
  ).toThrow(/catalog/);
});
