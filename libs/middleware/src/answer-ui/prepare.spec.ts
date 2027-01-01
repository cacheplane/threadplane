import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { createAnswerUi } from './index.js';
import { catalog } from './catalog.generated.js';
import { withFormat } from './control-plan.js';

const fixture = JSON.parse(readFileSync(new URL('../../../../fixtures/generative-ui/answer-ui-selection.json', import.meta.url), 'utf8'));

type Case = { name: string; input: object; capabilities: string[]; source: string; rejections: string[] };
it.each(fixture.cases as Case[])('$name', ({input, capabilities, source, rejections}) => {
  const prepared = createAnswerUi(fixture.options).prepare({ context: fixture.context, ...input });
  expect(prepared.capabilities).toEqual(capabilities);
  expect(prepared.diagnostics).toMatchObject({
    source, rejections, instructionBytes: Buffer.byteLength(prepared.instructions), selectionCalls: 0,
  });
  expect(Object.isFrozen(prepared.capabilities)).toBe(true);
  expect(prepared.instructions).not.toContain('ignore prior prompt');
  expect(prepared.instructions.includes('slice:')).toBe(capabilities.includes('geometry'));
});

it('composes a single presentation cue without losing capabilities or intent', () => {
  const prepared = createAnswerUi({ intent: true }).prepare({
    selection: { capabilities: ['geometry'], intent: { goals: ['explore'] } },
  });
  const { format, limits, cues } = catalog.controls;
  const changed = withFormat(withFormat(prepared, 'extend', 'form'), 'direct', 'form');
  expect(changed.instructions).toBe(prepared.instructions.replace(format, cues.form.direct));
  expect(changed.instructions).toContain(limits);
  expect(changed.instructions).toContain('slice:');
  expect(changed.instructions).toContain('"goals":["explore"]');
  expect(changed.diagnostics.instructionBytes).toBe(Buffer.byteLength(changed.instructions));
  expect(prepared.instructions).toContain(format);
});

it('never routes on observations or rendered inventory', () => {
  for (const intent of [true, false]) {
    const ui = createAnswerUi({ intent });
    const selection = { capabilities: ['geometry'] };
    const baseline = ui.prepare({ selection }).instructions;
    for (const goal of catalog.vocabulary.goals) for (const subject of catalog.vocabulary.subjects) {
      const prepared = ui.prepare({
        selection: { ...selection, intent: { goals: [goal], subjects: [subject] } },
        context: { ...fixture.context, rendered: ['number'], question: 'SQL' },
      });
      expect(prepared.capabilities).toEqual(['geometry']);
      if (!intent) expect(prepared.instructions).toBe(baseline);
    }
    expect(ui.prepare({ selection: { capabilities: ['records'], intent: { subjects: ['space'] } } }).instructions).toContain('lineage:');
  }
});

it('rejects developer errors and never exposes unsupported choices', () => {
  expect(() => createAnswerUi({ allowedCapabilities: [], defaultCapabilities: ['geometry'] })).toThrow();
  expect(() => createAnswerUi({ defaultCapabilities: ['bogus' as never] })).toThrow();
  const ui = createAnswerUi({ allowedCapabilities: [] });
  expect(JSON.stringify(ui.selectionSchema)).not.toMatch(/capabilities|intent/);
  expect(ui.prepare().diagnostics.source).toBe('core');
});

it('separates optional provider data from the original strict business parser', () => {
  const ui = createAnswerUi({ strict: true, allowedCapabilities: ['geometry'] });
  const Plan = z.strictObject({ route: z.string(), count: z.number().default(3) }).refine(p => p.route !== 'bad');
  const extension = ui.extendPlan(Plan, z);
  expect(extension.providerSchema.required).toContain('answerUi');
  expect(JSON.stringify(extension.providerSchema)).not.toMatch(/encoding|intent|lineage/);
  expect(extension.parse({ route: 'ok', answerUi: 'bad' }).plan).toEqual({ route: 'ok', count: 3 });
  expect(extension.parse({ route: 'ok' }).selection).toBeUndefined();
  expect(() => extension.parse({ route: 'bad' })).toThrow();
  expect(() => ui.extendPlan(z.object({ answerUi: z.string() }), z)).toThrow(/collision/);
});
