import { expect, test } from '@playwright/test';
import { journalCalls, MODEL_JOURNAL_CAPACITY, sentModes } from './support';

test('journalCalls counts a journal that can still grow and refuses one that cannot', () => {
  expect(journalCalls(new Array(7).fill({}))).toBe(7);
  expect(journalCalls(new Array(MODEL_JOURNAL_CAPACITY - 1).fill({}))).toBe(
    MODEL_JOURNAL_CAPACITY - 1
  );
  // Zero calls would let "no new call" pass before anything was asked.
  expect(() => journalCalls([])).toThrow(/empty/);
  expect(() => journalCalls({})).toThrow(/another shape/);
  // A full journal drops its oldest entry for each new one: its length is
  // the same before and after a model call.
  expect(() => journalCalls(new Array(MODEL_JOURNAL_CAPACITY).fill({}))).toThrow(
    /journal is full/
  );
});

test('sentModes reads the preference from the input state or the run metadata', () => {
  const run = (body: Record<string, unknown>) => ({
    path: '/threads/t/runs/stream',
    method: 'POST',
    body,
  });
  expect(
    sentModes([
      run({ input: { gen_ui_mode: 'a2ui' } }),
      // A regenerated run: input is the prompt alone.
      run({
        input: { messages: [] },
        metadata: { gen_ui_mode: 'intelligent-ui' },
      }),
      run({ input: null }),
      { path: '/threads', method: 'POST', body: {} },
    ])
  ).toEqual(['a2ui', 'intelligent-ui', undefined]);
});
