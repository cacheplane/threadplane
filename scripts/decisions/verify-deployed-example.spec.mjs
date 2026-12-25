import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judge, runError, truncate } from './judge.mjs';

const record = (over = {}) => ({
  id: 'd1',
  name: 'choose-components',
  version: '1',
  site: 'run',
  answers: {},
  outcome: { status: 'acted', selected: ['weather_card'] },
  model: 'jev-1.16.0',
  requestId: 'req_1',
  at: '2026-12-20T00:00:00Z',
  ...over,
});

test('passes one acted record from a jev model', () => {
  assert.deepEqual(judge({ decisions: [record()] }), { ok: true });
});

test('passes one abstained record from a jev model', () => {
  const r = record({ outcome: { status: 'abstained', reason: 'none_fits' } });
  assert.equal(judge({ decisions: [r] }).ok, true);
});

test('fails a failed record and prints its reason', () => {
  const r = record({ outcome: { status: 'failed', reason: 'timeout' }, model: undefined });
  const result = judge({ decisions: [r] });
  assert.equal(result.ok, false);
  assert.match(result.message, /failed/);
  assert.match(result.message, /timeout/);
});

test('fails a failed record without a reason', () => {
  const result = judge({ decisions: [record({ outcome: { status: 'failed' } })] });
  assert.equal(result.ok, false);
  assert.match(result.message, /failed/);
});

test('fails when decisions is missing or not a list', () => {
  for (const values of [undefined, null, {}, { decisions: 'x' }, { decisions: {} }, 'x']) {
    assert.equal(judge(values).ok, false, JSON.stringify(values));
  }
});

test('fails when the list holds no record', () => {
  assert.equal(judge({ decisions: [] }).ok, false);
});

test('fails a malformed record', () => {
  for (const bad of [null, 'x', {}, { name: 'choose-components' }, { ...record(), outcome: {} }]) {
    assert.equal(judge({ decisions: [bad] }).ok, false, JSON.stringify(bad));
  }
});

test('fails more than one record', () => {
  const result = judge({ decisions: [record(), record({ id: 'd2' })] });
  assert.equal(result.ok, false);
  assert.match(result.message, /2/);
});

test('fails a record with another name', () => {
  const result = judge({ decisions: [record({ name: 'route' })] });
  assert.equal(result.ok, false);
  assert.match(result.message, /choose-components/);
});

test('fails a suggested outcome', () => {
  assert.equal(judge({ decisions: [record({ outcome: { status: 'suggested' } })] }).ok, false);
});

test('fails a model that does not start with jev-', () => {
  for (const model of ['gpt-4o', undefined, 'xjev-1']) {
    assert.equal(judge({ decisions: [record({ model })] }).ok, false, String(model));
  }
});

test('truncate keeps a short body and cuts a long one to about 500 characters', () => {
  assert.equal(truncate('short'), 'short');
  assert.equal(truncate('x'.repeat(500)), 'x'.repeat(500));
  const cut = truncate('x'.repeat(2000));
  assert.ok(cut.startsWith('x'.repeat(500)));
  assert.ok(cut.length < 540, String(cut.length));
  assert.match(cut, /1500 more characters/);
});

test('runError finds the error a 200 runs/wait body carries', () => {
  assert.equal(runError({ messages: [], decisions: [] }), undefined);
  assert.equal(runError(null), undefined);
  assert.equal(runError([]), undefined);
  assert.equal(runError({ __error__: { error: 'ValueError', message: 'boom' } }), 'ValueError: boom');
  assert.equal(runError({ __error__: { error: 'ValueError' } }), 'ValueError');
  assert.equal(runError({ __error__: 'boom' }), 'boom');
  assert.ok(runError({ __error__: { error: 'E', message: 'y'.repeat(2000) } }).length < 540);
});
