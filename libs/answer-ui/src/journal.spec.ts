import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { checkQuota, recorded } from '../eval/budget.mts';
import { Journal, validateStage, type Limits, type Options } from '../eval/journal.mts';
import { isHeld } from '../eval/matrix.mts';
import { revisedReply, revisionSettings } from '../eval/revision';

const dirs: string[] = [];
const journals: Journal[] = [];
const limits: Limits = {
  maxCalls: 3, maxTokens: 20000, maxCostMicros: 100000, maxOutputTokens: 200, extraInputTokens: 50,
  inputMicrosPerMillion: 500000, outputMicrosPerMillion: 3000000,
};
function setup(changes: Partial<Limits> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'answer-ui-journal-'));
  dirs.push(dir);
  const budget = join(dir, 'budget.json');
  const recordings = join(dir, 'requests.db');
  writeFileSync(budget, JSON.stringify({ ...limits, ...changes }));
  return { budget, recordings, live: true, stage: 'dev' };
}
function open(options: Options) {
  const journal = new Journal(options);
  journals.push(journal);
  return journal;
}
afterEach(() => {
  for (const j of journals.splice(0)) j.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { force: true, recursive: true });
});

test('persists normalized evidence and marks, replays without a client and fails closed on a miss', async () => {
  const options = setup();
  const journal = open(options);
  const send = vi.fn(async () => ({
    value: { text: 'recorded', marks: [[12, 8]] }, inputTokens: 11, outputTokens: 2, ms: 16,
  }));
  const request = { instructions: 'Private instructions', model: 'provider-independent', input: ['private'] };
  const [first, duplicate] = await Promise.all([recorded(journal, request, send), recorded(journal, request, send)]);
  expect(first).toEqual(duplicate);
  expect(first.usage).toEqual({ calls: 1, inputTokens: 11, outputTokens: 2, costMicros: 12, estimated: false });
  const local = open({ recordings: options.recordings });
  expect(await recorded(local, { ...request }, send)).toEqual(first);
  await expect(recorded(local, { ...request, input: ['changed'] }, send)).rejects.toThrow('no matching');
  expect(send).toHaveBeenCalledTimes(1);
  expect(readFileSync(options.recordings).includes('Private instructions')).toBe(false);
  const changed = await recorded(open(options), { ...request, instructions: 'changed' }, send);
  expect(changed.requestKeys).not.toEqual(first.requestKeys);
  await recorded(open({ ...options, sample: '2' }), request, send);
  expect(send).toHaveBeenCalledTimes(3);
  expect(local.totals()).toEqual({ calls: 3, inputTokens: 33, outputTokens: 6, costMicros: 36, estimated: false });
});

test('a quota denial stops new reservations across workers, including retries and new samples', async () => {
  const options = setup({ maxCalls: 10 });
  const first = open(options);
  const other = open({ ...options, retryErrors: true });
  const inflight = other.begin('in flight');
  const denied = vi.fn(async () => {
    throw Object.assign(new Error('private detail'), { status: 429, code: 'insufficient_quota' });
  });
  const result = await recorded(first, 'one', denied);
  expect(result.error).toBe('ProviderQuotaExceeded');
  expect(result.usage.estimated).toBe(true);
  expect(() => other.begin('two')).toThrow(/quota/i);
  await expect(recorded(other, 'one', denied)).rejects.toThrow(/quota/i);
  expect(() => open({ ...options, sample: '2' }).begin('three')).toThrow(/quota/i);
  if (inflight.id === undefined) throw Error('Expected an in-flight reservation');
  other.finish(inflight.id, { value: 'ok', ms: 2 });
  expect(first.begin('in flight').result?.value).toBe('ok');
  const replay = open({ recordings: options.recordings });
  expect(await recorded(replay, 'one', denied)).toEqual(result);
  expect(denied).toHaveBeenCalledTimes(1);
  expect(replay.totals().calls).toBe(2);
  expect(readFileSync(options.recordings).includes('private detail')).toBe(false);
});

test.each([
  { status: 402 },
  { code: 'insufficient_quota' },
  { body: { error: { type: 'billing_hard_limit_reached' } } },
])('stream failures with explicit billing signals stop collection before saving partial output', async signal => {
  const options = setup();
  const journal = open(options);
  const result = await recorded(journal, 'stream', async () => {
    checkQuota(signal);
    return { value: 'partial answer', ms: 2 };
  });
  expect(result.error).toBe('ProviderQuotaExceeded');
  expect(result.value).toBeUndefined();
  expect(() => journal.begin('next')).toThrow(/quota/i);
});

test('an ordinary throttle does not close the shared budget', async () => {
  const journal = open(setup());
  await recorded(journal, 'one', async () => {
    throw Object.assign(new Error(), { status: 429, code: 'rate_limit_exceeded' });
  });
  expect(journal.begin('different').id).toBeDefined();
});

test('failed, retried and uncertain attempts debit the same ledger across processes', () => {
  const options = setup();
  const first = open(options);
  const other = open({ ...options, retryInterrupted: true, retryErrors: true });
  first.begin('pending', 2147483647);
  expect(() => first.begin('pending')).toThrow('pending');
  const retry = other.begin('pending');
  if (retry.id === undefined) throw Error('Expected a new reservation');
  expect(() => other.begin('pending')).toThrow('pending');
  other.finish(retry.id, { error: 'APIError', ms: 10 });
  expect(first.begin('pending').result?.error).toBe('APIError');
  other.begin('pending');
  expect(() => first.begin('different')).toThrow('call limit');
  expect(other.totals()).toMatchObject({ calls: 3, estimated: true, outputTokens: 600 });
});

test('cache hits and interrupted retries release the write lock even on Node 22', () => {
  const options = setup();
  const first = open(options);
  const other = open({ ...options, retryInterrupted: true });
  const attempt = first.begin('in flight');
  expect(() => other.begin('in flight')).toThrow('pending');
  expect(other.totals().calls).toBe(1);
  if (attempt.id === undefined) throw Error('Expected a reserved attempt');
  first.finish(attempt.id, { value: 'done', inputTokens: 5, outputTokens: 3, ms: 1 });
  expect(other.begin('in flight').result?.value).toBe('done');
  expect(first.begin('next').id).toBeDefined();
  expect(other.totals().calls).toBe(2);
});

test.each([[0, 0, 0], [0, 4, 4], [10, 0, 10], [10, 2, 100]])(
  'retains the full reservation for unreliable usage (%s, %s, %s)',
  (inputTokens, outputTokens, totalTokens) => {
    const journal = open(setup({ maxTokens: 400 }));
    const attempt = journal.begin('one');
    const reserved = journal.totals();
    if (attempt.id === undefined) throw Error('Expected a reserved attempt');
    journal.finish(attempt.id, { inputTokens, outputTokens, totalTokens, ms: 2 });
    expect(journal.totals()).toEqual(reserved);
    expect(() => journal.begin('two')).toThrow('token limit');
  }
);

test('a revision combines both attempts without crediting the original plan or model', async () => {
  const journal = open(setup());
  const first = await recorded(journal, 'original', async () => ({ value: 'Draft', ms: 50 }));
  const revision = await recorded(journal, 'revision', async () => ({
    value: { text: 'Final', model: 'revision-snapshot', tokens: 2 }, ms: 20, inputTokens: 10, outputTokens: 2,
  }));
  const source = {
    ...first, question: 'How?', text: 'Draft', instructions: 'Original prompt', model: 'original',
    tokens: 4, rounds: 1, plans: [{ decision: 'prose' }], marks: [] as [number, number][],
  };
  const result = revisedReply(source, revision, 'revision', 'New prompt', false);
  expect(result).toMatchObject({
    question: 'How?', text: 'Final', ms: 70, reviseMs: 20, usage: journal.totals(), tokens: 2,
    model: 'revision-snapshot', requestKeys: [...first.requestKeys, ...revision.requestKeys],
  });
  expect(result.usage?.estimated).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/Original prompt|New prompt|plans|rounds/);
  const legacy = revisedReply({ ...source, usage: undefined }, { ...revision, value: 'Legacy' }, 'revision', 'New prompt', true);
  expect(legacy).toMatchObject({
    model: 'revision', text: 'Legacy', instructions: 'New prompt', revisionUsage: revision.usage,
  });
  expect(legacy.usage).toBeUndefined();
  const error = revisedReply(source, { ...revision, error: 'failed' }, 'revision', 'New prompt', false);
  expect(error).toMatchObject({ error: 'failed', text: 'Draft', usage: journal.totals() });

  const prior = { requestedModel: 'original', requestedEffort: 'low', instructionDigest: 'x' };
  const settings = revisionSettings(prior, 'revision', 'high', 'Prompt', 'Review');
  expect(settings).toMatchObject({ requestedModel: 'revision', requestedEffort: 'high' });
  expect(settings.instructionDigest).not.toBe(prior.instructionDigest);
  expect(revisionSettings({ ...prior, instructionDigest: 'y' }, 'revision', 'high', 'Prompt', 'Review')).not.toEqual(settings);
  expect(revisionSettings(prior, 'revision', 'high', 'Changed', 'Review')).not.toEqual(settings);
});

test('the generator replays a complete two-turn stream without credentials', async () => {
  const options = setup();
  const journal = open(options);
  const dir = dirname(options.recordings);
  const file = join(dir, 'questions.json');
  const system = join(dir, 'system.txt');
  const output = join(dir, 'answers.json');
  const instructions = 'reviewed system text';
  const turns = ['Question', 'Why?'];
  writeFileSync(file, JSON.stringify([{ id: 'one', domain: 'math', need: 'test', turns }]));
  writeFileSync(system, instructions);
  const input: { role: string; content: string }[] = [];
  for (const [i, question] of turns.entries()) {
    input.push({ role: 'user', content: question });
    const params = { model: 'test', input, instructions, store: false, stream: true, max_output_tokens: 200 };
    const text = 'answer-' + i;
    await recorded(journal, { kind: 'generate', params }, async () => ({
      value: { text, marks: [[10, 8]], tokens: 2 }, inputTokens: 10, outputTokens: 2, ms: 14,
    }));
    input.push({ role: 'assistant', content: text });
  }
  const replay = spawnSync(process.execPath, ['--import', 'tsx', 'eval/generate.mts', file, system, output,
    '--stage', 'local', '--recordings', options.recordings, '--capture-instructions'],
  { cwd: resolve(import.meta.dirname, '..'), encoding: 'utf8',
    env: { EVAL_MODEL: 'test', OPENAI_BASE_URL: process.env['OPENAI_BASE_URL'] } });
  expect(replay.status, replay.stderr).toBe(0);
  expect(JSON.parse(readFileSync(output, 'utf8'))[0].replies).toMatchObject(turns.map((question, i) => ({
    question, text: 'answer-' + i, instructions, marks: [[10, 8]], ms: 14, usage: { calls: 1, costMicros: 11 },
  })));
  expect(journal.totals().calls).toBe(2);
});

test.each([
  [{ maxTokens: 500 }, 'token limit'],
  [{ maxCostMicros: 1250 }, 'cost limit'],
] as const)('reserves concurrent worst cases before invoking a provider', (changes, error) => {
  const options = setup(changes);
  const first = open(options);
  const other = open(options);
  const { id } = first.begin('one');
  if (id === undefined) throw Error('Expected a new reservation');
  expect(() => other.begin('two')).toThrow(error);
  first.finish(id, { value: '1', inputTokens: 1, outputTokens: 1, ms: 5 });
  expect(() => other.begin('two')).not.toThrow();
  expect(() => first.finish(id, { value: '2', ms: 0 })).toThrow('finished');
  writeFileSync(options.budget, JSON.stringify({ ...limits, maxCalls: 80 }));
  expect(() => open(options)).toThrow('differs');
});

test('local replay cannot go live and release collection needs separate approval', () => {
  const options = setup();
  const ids = Array.from({ length: 100 }, (_, i) => 'thread-' + i);
  const panel = ids.filter(id => !isHeld(id));
  const held = ids.filter(isHeld);
  expect(() => validateStage({ ...options, stage: 'local' }, panel)).toThrow('dev');
  expect(() => validateStage(options, panel.slice(0, 12))).not.toThrow();
  expect(() => validateStage(options, panel.slice(0, 13))).toThrow('12');
  const candidate = { ...options, stage: 'candidate' };
  expect(() => validateStage(candidate, panel.slice(0, 48))).not.toThrow();
  expect(() => validateStage(candidate, panel.slice(0, 49))).toThrow('48');
  expect(() => validateStage(candidate, held.slice(0, 1))).toThrow('open');
  const release = { ...options, stage: 'release' };
  expect(() => validateStage(release, held)).toThrow('approve-release');
  expect(() => validateStage({ ...release, approveRelease: true }, held)).not.toThrow();
  expect(() => validateStage({ ...release, approveRelease: true, captureInstructions: true }, held)).toThrow('open');
});
