import { assert, expect, test } from 'vitest';
import { diagnostics, guidedInstructions, routedInstructions } from '../eval/diagnose';
import type { Answer } from '../eval/generate.mjs';
import { isHeld, loadMatrix, questionsFor } from '../eval/matrix.mjs';
import { references } from '../eval/reference.mjs';
import { capabilityCatalog, selectInstructions } from '../server/capabilities';

const matrix = loadMatrix();
const open = matrix.find(t => t.id === 'text-encoding-01');
assert.isDefined(open);
const [question] = questionsFor([open]);
const saved = (q = question): Answer => ({
  ...q, replies: q.turns.map((question, i) => ({
    question, text: 'prior ' + i, ms: 10, marks: [[10, 7]], tokens: 3, instructionUnits: 400,
  })),
});

test('paired guidance accepts complete open conversations only', () => {
  const [held] = questionsFor(matrix.filter(t => isHeld(t.id)));
  const run = saved();
  const authored = references();
  const request = { requestedModel: 'sample', requestedEffort: 'default', instructionDigest: 'one' };
  const recording = { ...run, ...request };
  expect(() => diagnostics('format', [question], [recording], request)).not.toThrow();
  for (const changed of [{ requestedModel: 'other' }, { requestedEffort: 'low' }, { instructionDigest: 'two' }])
    expect(() => diagnostics('format', [question], [recording], { ...request, ...changed })).toThrow(/same model/);
  expect(() => diagnostics('format', authored, authored)).toThrow(/open/);
  expect(() => diagnostics('format', [question], [{ ...run, diagnostic: 'replay' }])).toThrow(/open/);
  for (const arm of ['replay', 'routed', 'format', 'capabilities']) {
    expect(() => diagnostics(arm, [held], [saved(held)])).toThrow(/open/);
    expect(() => diagnostics(arm, [question, question], [run, run])).toThrow();
    expect(() => diagnostics(arm, [question], [{ ...run, replies: run.replies.slice(1) }])).toThrow();
    expect(() => diagnostics(arm, [question], [{ ...run, replies: [...run.replies].reverse() }])).toThrow();
    expect(() => diagnostics(arm, [question], [{ ...run, replies: run.replies.map(r => ({ ...r, error: 'retry' })) }])).toThrow();
  }
  expect(() => diagnostics('guess', [question], [run])).toThrow();
});

test('isolates the rules directive with identical agent syntax, examples and saved replies', () => {
  expect(diagnostics('routed', [question], [saved()])).toEqual(diagnostics('replay', [question], [saved()]));
  const catalog = capabilityCatalog;
  const agent = selectInstructions([], catalog, { intent: 'agent' });
  const fixed = agent.slice(0, -catalog.agentIntent.guidance.defer.length);
  for (const q of ['How does UTF-8 work?', 'Just the number.', 'Give me a standalone calculator.']) {
    const ordinary = selectInstructions([q], catalog);
    const directive = ordinary.split('\n\n').at(-1);
    expect(routedInstructions([q], catalog, {})).toBe(fixed + directive);
  }
});

test('fixing format alone leaves every other instruction intact', () => {
  for (const q of ['How does UTF-8 work?', 'Just the number.']) {
    const original = selectInstructions([q], capabilityCatalog, { intent: 'model' });
    for (const format of ['prose', 'block', 'prose+block'] as const) {
      const guided = guidedInstructions([q], capabilityCatalog, {}, { format, tags: [] });
      const body = (s: string) => s.slice(0, s.lastIndexOf('\n\n'));
      expect(body(guided)).toEqual(body(original));
    }
  }
});

test('the three arms share prior answers and disclose only the selected enum and supported tags', () => {
  const arm = (name: string) => {
    const plan = diagnostics(name, [question], [saved()]).get(question.id);
    assert.isDefined(plan);
    return plan;
  };
  const replay = arm('replay');
  const format = arm('format');
  const tags = arm('capabilities');
  expect(replay.previous).toEqual(['prior 0', 'prior 1', 'prior 2']);
  expect(tags.previous).toEqual(format.previous);
  expect(format.previous).toEqual(replay.previous);
  expect(replay.hints).toEqual([undefined, undefined, undefined]);
  expect(format.hints[1]).toEqual({ format: 'block', tags: [] });
  expect(tags.hints[0]).toEqual({ format: 'prose+block', tags: ['unicode'] });
  const guide = (hint: NonNullable<typeof tags.hints[number]>) =>
    guidedInstructions(['Just the number.'], capabilityCatalog, {}, hint);
  assert.isDefined(format.hints[1]);
  assert.isDefined(tags.hints[0]);
  expect(guide(format.hints[1])).not.toContain('unicode: {');
  const contents = guide(tags.hints[0]);
  expect(contents).toContain('unicode: {');
  expect(contents).toContain('Suggested components: unicode.');
  expect(contents).toContain('then include a working');
  for (const turn of open.turns) {
    const { why, layout, defaults, mustBeTrue } = turn.ideal;
    for (const privateText of [turn.intent, why, layout, defaults, ...mustBeTrue])
      expect(contents).not.toContain(privateText);
  }
  expect(guide({ format: 'prose', tags: [] })).not.toContain('answer-ui-v1');
  expect(guide({ format: 'block', tags: ['circle'] })).toContain('circle: Fill &');
});
