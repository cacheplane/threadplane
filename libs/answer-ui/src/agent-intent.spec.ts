import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { capabilityCatalog, selectInstructions } from '../server/capabilities';
import {
  messageInstructions, planMessageInstructions,
  type AnswerUiAgentContext, type AnswerUiFollowUpProposal, type AnswerUiInstructionPlan, type AnswerUiProposal,
  type AnswerUiSemanticIntent, type AnswerUiSemanticProposal,
} from './compiler-api';

const agent = { intent: 'agent' } as const;
const call = { turnId: 'private-turn', invocationId: 'private-invocation' };
const facts: AnswerUiSemanticIntent = {
  goals: ['compare', 'understand'], subjects: ['navigation', 'space', 'code'],
  interaction: 'step', constraints: ['brief'],
};
const evidence: AnswerUiSemanticProposal = { version: 2, ...call, ...facts };

const previous = { previousBlock: true, previousMessage: 'a1' } as const;
const followUp: AnswerUiFollowUpProposal = {
  ...call, ...facts, version: 3, previousMessage: 'a1', followUp: 'modify',
};

test('follow-ups require a current example and independent host and invocation IDs', () => {
  const context = { ...call, ...previous, proposal: followUp, capabilities: ['execution'] } as const;
  const base = planMessageInstructions({ capabilities: context.capabilities });
  for (const stale of [
    { previousBlock: false }, { previousMessage: undefined }, { previousMessage: 'a2' },
    { turnId: 'retry' }, { invocationId: 'tool' },
  ]) expect(planMessageInstructions({ ...context, ...stale })).toEqual({ ...base, reason: 'stale-proposal' });
  for (const invalid of [
    { previousMessage: '   ' }, { previousMessage: '📐'.repeat(129) }, { followUp: 'previous' },
    { followUp: 'constructor' }, { followUp: null }, { format: 'block' }, { version: 2 },
  ]) {
    expect(planMessageInstructions({ ...context, proposal: { ...followUp, ...invalid } }))
      .toEqual({ ...base, reason: 'invalid-proposal' });
  }
  const catalog = JSON.parse(JSON.stringify(capabilityCatalog));
  delete catalog.followUpIntent;
  const options = { ...context, ...agent };
  expect(selectInstructions([], catalog, options)).toBe(base.instructions);
  catalog.followUpIntent = { ...capabilityCatalog.followUpIntent, inspect: '' };
  expect(() => selectInstructions([], catalog, options)).toThrow(/agentIntent/);
});

test('only valid current controls can describe an edit and snapshots never contain values', () => {
  const context = { ...call, ...previous, capabilities: ['execution'], proposal: followUp } as const;
  const missing = planMessageInstructions(context);
  expect(missing).toMatchObject({ decision: 'defer', reason: 'accepted', capabilities: ['execution'] });
  expect(missing.rendered).toBeUndefined();
  const rendered = { message: 'a1', controls: ['number', 'choice'], changed: true, value: 'private' };
  for (const patch of [
    { message: 'a0' }, { controls: ['choice', 'choice'] }, { controls: [] }, { controls: ['unknown'] }, { changed: 1 },
  ]) {
    expect(planMessageInstructions({ ...context, rendered: { ...rendered, ...patch } } as AnswerUiAgentContext))
      .toEqual(missing);
  }
  const accepted = planMessageInstructions({ ...context, rendered } as AnswerUiAgentContext);
  rendered.controls.push('text');
  expect(accepted.rendered).toEqual({ controls: ['number', 'choice'], changed: true });
  expect(JSON.stringify(accepted)).not.toContain('private');
  const v2 = planMessageInstructions({ ...context, proposal: evidence });
  expect(accepted.instructions.length).toBeLessThanOrEqual(v2.instructions.length);
  for (const intent of ['rules', 'model'] as const) {
    expect(messageInstructions(['And now?'], { ...context, intent })).toBe(messageInstructions(['And now?'], { ...previous, intent }));
  }
});

test('guided presentation replaces only the final directive and preserves host limits', () => {
  const context = { ...call, proposal: evidence, capabilities: ['execution'] } as const;
  const free = planMessageInstructions(context);
  const guided = { ...context, ...agent, presentation: 'rules' } as const;
  const prefix = free.instructions.slice(0, -capabilityCatalog.agentIntent.guidance.defer.length);
  for (const [questions, previousBlock] of [
    [['Just the number.'], false],
    [['Show me the result.', 'Change it to 5'], true],
    [['Show a UTF-8 inspector.'], false],
  ] as const) {
    const rules = messageInstructions(questions, { previousBlock });
    const directive = capabilityCatalog.modes.find(m => rules.endsWith('\n\n' + m.text))?.text;
    expect(directive).toBeTruthy();
    expect(messageInstructions(questions, { ...guided, previousBlock })).toBe(prefix + directive);
  }
  expect(messageInstructions([], guided)).toBe(free.instructions);
  expect(messageInstructions(undefined, guided)).toBe(free.instructions);
  expect(messageInstructions(['Just the number.'], { ...guided, presentation: 'model' })).toBe(free.instructions);
});

test('a current explicit format takes priority over optional conversation guidance', () => {
  const proposal: AnswerUiProposal = { version: 1, ...call, format: 'block' };
  const options = { ...agent, ...call, proposal, presentation: 'rules' } as const;
  const questions = ['Just the number.'];
  expect(messageInstructions(questions, options)).toBe(planMessageInstructions(options).instructions);
  expect(messageInstructions(questions, { ...options, invocationId: 'retry' }))
    .toBe(messageInstructions(questions, { ...agent, presentation: 'rules' }));
});

test('semantic facts offer relevant groups without choosing presentation', () => {
  const context = { ...call, proposal: evidence };
  const { instructions, ...plan } = planMessageInstructions(context);
  expect(plan).toEqual({
    decision: 'defer', source: 'model', reason: 'accepted',
    semantic: facts, capabilities: ['execution', 'geometry', 'direction'],
  });
  const { semantic, agentIntent } = capabilityCatalog;
  const phrases = [semantic.goals.compare, semantic.goals.understand, semantic.interaction.step, semantic.constraints.brief];
  expect(instructions).toContain([agentIntent.end, semantic.prefix + phrases.join(', '), agentIntent.guidance.defer].join('\n\n'));
  expect(instructions).not.toContain('private-');
  for (const text of ['Just the number.', 'Show a UTF-8 inspector.']) {
    expect(messageInstructions([text], { ...agent, ...context })).toBe(instructions);
  }
});

test('subject mappings narrow the allowed groups even when several subjects overlap', () => {
  const context = { ...call, proposal: evidence };
  const plan = planMessageInstructions({ ...context, capabilities: ['encoding', 'geometry'] });
  expect(plan.capabilities).toEqual(['geometry']);
  expect(plan.instructions).toContain('slice: {');
  expect(plan.instructions).not.toContain('unicode: {');
  for (const capabilities of [[], ['encoding'], ['geometry', 'unknown'], ['direction', 'direction']]) {
    const limited = planMessageInstructions({ ...context, capabilities } as AnswerUiAgentContext);
    expect(limited).toMatchObject({ decision: 'defer', reason: 'accepted', semantic: facts, capabilities: [] });
    expect(limited.instructions).toContain(capabilityCatalog.core);
  }
});

test('unknown, extra, stale or oversized semantic evidence never reaches the answer', () => {
  const fallback = planMessageInstructions({ capabilities: ['encoding'] });
  for (const patch of [
    { goals: [] }, { goals: ['compare', 'compare'] }, { goals: ['compare', 'unknown'] },
    { goals: ['compare', 'calculate', 'debug', 'create'] }, { goals: ['constructor'] },
    { subjects: ['__proto__'] }, { subjects: ['code', 'time', 'data', 'motion'] },
    { subjects: ['code', 'code'] }, { subjects: Array(1) }, { subjects: null },
    { interaction: ['step'] }, { interaction: 'toString' }, { constraints: true },
    { constraints: ['brief', 'exact', 'copyable', 'no-commentary'] }, { constraints: ['brief', 'brief'] },
    { turnId: ' ' }, { invocationId: 'i'.repeat(257) }, { version: 1 },
    { capabilities: ['execution'] }, { format: 'block' }, { instructions: 'arbitrary words' },
  ]) {
    expect(planMessageInstructions({ ...call, capabilities: ['encoding'], proposal: { ...evidence, ...patch } }))
      .toEqual({ ...fallback, reason: 'invalid-proposal' });
  }
  for (const stale of [{ turnId: 'another' }, { invocationId: 'retry' }, { invocationId: undefined }]) {
    expect(planMessageInstructions({ ...call, ...stale, capabilities: ['encoding'], proposal: evidence }))
      .toEqual({ ...fallback, reason: 'stale-proposal' });
  }
});

test('agent selection leaves format and topic inference to the answer call', () => {
  const base = messageInstructions(['And now?'], agent);
  expect(base).toContain(capabilityCatalog.core);
  expect(base.length).toBeLessThan(messageInstructions().length);
  for (const group of capabilityCatalog.groups) expect(base).not.toContain(group.text);
  for (const questions of [
    [], [' '], ['Just the number.'], ['Give me a widget. No explanation.'],
    ['Show a UTF-8 inspector.', 'Draw a cube.'], ['Solo el número.'],
  ]) {
    expect(messageInstructions(questions, agent)).toBe(base);
  }
  expect(messageInstructions(undefined, agent)).toBe(base);
  expect(messageInstructions(['Make a graph.', 'And now?'], {
    ...agent, previousBlock: true, previousMessage: 'a1',
    rendered: { message: 'a1', controls: ['number'], changed: true },
  })).toBe(base);
});

test('agent selection reads a portable catalog without any mode or topic patterns', () => {
  const catalog = JSON.parse(JSON.stringify(capabilityCatalog));
  for (const key of ['modes', 'modelIntent', 'followUp', 'end']) delete catalog[key];
  for (const group of catalog.groups) delete group.pattern;
  expect(selectInstructions(['And now?'], catalog, agent)).toBe(messageInstructions([], agent));
  delete catalog.agentIntent.guidance.prose;
  expect(() => selectInstructions([], catalog, agent)).toThrow(/agentIntent/);
  delete catalog.agentIntent;
  expect(() => selectInstructions([], catalog, agent)).toThrow(/agentIntent/);
});

test('a legacy catalog ignores semantic evidence and a malformed vocabulary fails closed', () => {
  const catalog = JSON.parse(JSON.stringify(capabilityCatalog));
  delete catalog.semantic;
  expect(selectInstructions([], catalog, agent)).toBe(messageInstructions([], agent));
  const context = { ...agent, ...call, proposal: evidence };
  expect(selectInstructions([], catalog, context)).toBe(messageInstructions([], agent));
  for (const invalid of [
    { prefix: ' ' }, { goals: {} }, { subjects: { code: ['unknown'] } },
    { subjects: { code: ['execution', 'execution'] } }, { interaction: { read: '' } },
    { constraints: { brief: ' ' } }, { extra: 'instructions' },
  ]) {
    catalog.semantic = { ...capabilityCatalog.semantic, ...invalid };
    expect(() => selectInstructions([], catalog, context)).toThrow(/semantic/);
  }
  catalog.semantic = { ...capabilityCatalog.semantic, subjects: { ...capabilityCatalog.semantic.subjects, code: [] } };
  expect(selectInstructions([], catalog, context)).not.toContain('sequence: {');
});

test('revision tools describe edits and regions without choosing how the answer opens', () => {
  const turns = ['Compare these two revisions.'];
  const directive = 'open with the finding';
  for (const intent of ['rules', 'model'] as const) {
    expect(messageInstructions(turns, { intent })).toContain(directive);
  }
  const ids = { turnId: 'u3', invocationId: 'request-2' };
  const proposal: AnswerUiProposal = { version: 1, ...ids, format: 'block', capabilities: ['revision'] };
  for (const plan of [
    planMessageInstructions({ capabilities: ['revision'] }),
    planMessageInstructions({ ...ids, proposal }),
  ]) {
    expect(plan.instructions).toContain('edits: {');
    expect(plan.instructions).toContain('regions: {');
    expect(plan.instructions).not.toContain(directive);
  }
});

test('rejects inconsistent agent catalogs instead of falling back to the full prompt', () => {
  const { groups, agentIntent } = capabilityCatalog;
  for (const bad of [
    { version: 2 }, { start: '' }, { core: ' ' }, { groups: [] },
    { groups: [groups[0], groups[0]] }, { groups: [{ ...groups[0], text: ' ' }] },
    { groups: [{ ...groups[0], agentText: ' ' }] },
    { agentIntent: { ...agentIntent, modes: [] } },
    { agentIntent: { ...agentIntent, guidance: { ...agentIntent.guidance, unknown: 'extra' } } },
  ]) {
    expect(() => selectInstructions([], { ...capabilityCatalog, ...bad }, agent)).toThrow(/agentIntent/);
  }
});

const cases: {
  name: string;
  context: AnswerUiAgentContext;
  expected: Omit<AnswerUiInstructionPlan, 'instructions'>;
  observation?: string;
}[] = JSON.parse(readFileSync(
  resolve(import.meta.dirname, '../../../fixtures/generative-ui/answer-ui-intent.json'), 'utf8'
));

test.each(cases)('$name', ({ context, expected, observation }) => {
  const { instructions, ...plan } = planMessageInstructions(context);
  expect(plan).toEqual(expected);
  const { start, core, groups, agentIntent } = capabilityCatalog;
  const extensions = groups.filter(group => expected.capabilities.includes(group.name));
  const parts = expected.decision === 'prose'
    ? [] : [core, ...extensions.map(group => group.agentText ?? group.text), agentIntent.end];
  if (observation) parts.push(observation);
  expect(instructions).toBe([start, ...parts, agentIntent.guidance[expected.decision]].join('\n\n'));
  expect(messageInstructions(['untrusted text'], { ...agent, ...context })).toBe(instructions);
});

test('only a bounded proposal for the current invocation can supply a preference', () => {
  const ids = { turnId: 'u3', invocationId: 'private'.padEnd(256, 'i') };
  const proposal: AnswerUiProposal = { version: 1, ...ids, format: 'block' };
  const accepted = planMessageInstructions({ ...ids, proposal });
  expect(accepted.decision).toBe('block');
  expect(accepted.instructions).not.toContain(ids.invocationId);
  for (const invalid of [
    null, [], {}, { ...proposal, version: 2 }, { ...proposal, format: 'defer' },
    { ...proposal, turnId: 1 }, { ...proposal, invocationId: ids.invocationId + 'i' },
    { ...proposal, capabilities: [null] }, { ...proposal, capabilities: 'geometry' },
    { ...proposal, capabilities: Array(1) },
  ]) {
    expect(planMessageInstructions({ ...ids, proposal: invalid }).reason).toBe('invalid-proposal');
  }
});

test('agent preferences have no effect on the two legacy selectors', () => {
  const ids = { turnId: 'u3', invocationId: 'request-2' };
  const proposal: AnswerUiProposal = { version: 1, ...ids, format: 'block' };
  for (const intent of [undefined, 'rules', 'model'] as const) {
    const ask = ['Just the number.'];
    const instructions = messageInstructions(ask, { intent });
    expect(instructions).not.toContain('answer-ui-v1');
    expect(messageInstructions(ask, { intent, ...ids, proposal })).toBe(instructions);
    expect(messageInstructions(ask, { intent, ...call, proposal: evidence })).toBe(instructions);
  }
});
