import { expect, test, vi } from 'vitest';
import { connect } from './client';

function setup() {
  const worker = {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: null,
    onerror: null,
  } as unknown as Worker;
  const changed = vi.fn(),
    failed = vi.fn();
  const rejected = vi.fn();
  const session = connect(() => worker, changed, failed, {
    onInputRejected: rejected,
  });
  const reply = (data: unknown) =>
    worker.onmessage?.call(worker, { data } as MessageEvent);
  const frame = {
    revision: 1,
    nodes: [{ type: 'slider', label: 'Servings', min: 1, max: 12, value: 3 }],
  };
  return { worker, changed, failed, session, reply, frame, rejected };
}
const init = { kind: 'init', selective: true, revision: 1, source: 'first' };
test('transport completion can wait for a delivered frame, with cancellation on disposal', async () => {
  const { session, reply, frame, changed } = setup();
  session.install(init);
  session.install({ kind: 'append', revision: 2, source: 'next' });
  const complete = vi.fn();
  const last = session.whenFrame(2);
  expect(session.whenFrame(2)).toBe(last);
  const result = last.then(complete);
  reply(frame);
  await session.whenFrame(1);
  expect(complete).not.toHaveBeenCalled();
  reply({ revision: 2, node: { type: 'text', value: 'Done' } });
  await result;
  expect(changed).toHaveBeenCalledTimes(2);
  expect(complete).toHaveBeenCalledOnce();
  await expect(session.whenFrame(3)).rejects.toThrow('revision');
  session.install({ kind: 'append', revision: 3, source: 'more' });
  const pending = session.whenFrame(3);
  session.dispose();
  await expect(pending).rejects.toThrow('closed');
  await expect(session.whenFrame(1)).rejects.toThrow('closed');
});
test('a terminal failure rejects a pending frame acknowledgement', async () => {
  const { session, reply, failed } = setup();
  session.install(init);
  const pending = session.whenFrame(1);
  reply(null);
  await expect(pending).rejects.toThrow('closed');
  expect(failed).toHaveBeenCalledWith({ code: 'guest-failed', revision: 0 });
});
test('a rapid edit survives a change in the label of its compiled slot', () => {
  const { session, reply, frame, worker, failed, changed } = setup();
  session.install(init);
  reply(frame);
  session.input(0, 4);
  session.input(0, 5);
  const patch = (value: number) => ({
    revision: 1,
    indices: [0],
    nodes: [{ ...frame.nodes[0], value, label: 'Servings: ' + value }],
  });
  reply(patch(4));
  expect(failed).not.toHaveBeenCalled();
  expect(worker.postMessage).toHaveBeenLastCalledWith({
    type: 'input',
    index: 0,
    value: 5,
    revision: 1,
  });
  reply(patch(5));
  expect(changed).toHaveBeenCalledTimes(2);
  session.dispose();
});
test('a stale queued choice is discarded without stopping the answer', () => {
  const { session, reply, frame, failed, rejected, changed } = setup();
  session.install(init);
  reply(frame);
  session.install({ kind: 'append', revision: 2, source: 'second' });
  const choice = {
    type: 'select',
    label: 'Travel',
    value: 0,
    options: ['Rail', 'Coach'],
  };
  reply({ revision: 2, node: choice });
  session.input(0, 5);
  session.input(1, 1);
  reply({
    revision: 2,
    indices: [0, 1],
    nodes: [
      { ...frame.nodes[0], value: 5 },
      { ...choice, options: ['Rail', 'Bus'] },
    ],
  });
  expect(failed).not.toHaveBeenCalled();
  expect(rejected).toHaveBeenCalledWith({
    code: 'stale-input',
    index: 1,
    revision: 2,
  });
  expect(changed).toHaveBeenCalledTimes(3);
  session.dispose();
});
test('input racing a later revision reaches the same slider and never overwrites a newer edit', () => {
  const { session, reply, frame, worker } = setup();
  session.install({ kind: 'full', revision: 1, source: 'first' });
  reply(frame);
  session.install({ kind: 'full', revision: 2, source: 'second' });
  session.input(0, 5);
  session.input(0, 7);
  reply({
    revision: 2,
    nodes: [...frame.nodes, { type: 'text', value: 'Done' }],
  });
  expect(worker.postMessage).toHaveBeenLastCalledWith({
    type: 'input',
    revision: 2,
    index: 0,
    value: 7,
  });
  session.dispose();
});
test('invalid frames terminate the worker and late replies are ignored', () => {
  const { session, worker, reply, changed, failed, frame } = setup();
  session.install({ kind: 'full', revision: 1, source: 'first' });
  reply({ ...frame, revision: 3 });
  reply(frame);
  expect(changed).not.toHaveBeenCalled();
  expect(failed).toHaveBeenCalledOnce();
  expect(failed).toHaveBeenCalledWith({ code: 'invalid-reply', revision: 0 });
  expect(worker.terminate).toHaveBeenCalledOnce();
});
test('an edit is not redirected to a control with a new label during a revision', () => {
  const { session, failed, reply, frame } = setup();
  session.install({ kind: 'full', revision: 1, source: 'first' });
  reply(frame);
  session.install({ kind: 'full', revision: 2, source: 'second' });
  session.input(0, 5);
  reply({
    revision: 2,
    nodes: [
      { ...frame.nodes[0], label: 'Other' },
      { type: 'text', value: 'Hi' },
    ],
  });
  expect(failed).toHaveBeenCalledOnce();
});
test('a pending choice cannot silently change meaning on a later revision', () => {
  const { session, failed, reply } = setup();
  const choice = {
    type: 'select',
    label: 'Travel',
    value: 0,
    options: ['Rail', 'Coach'],
  };
  session.install({ kind: 'full', revision: 1, source: 'first' });
  reply({ revision: 1, nodes: [choice] });
  session.install({ kind: 'full', revision: 2, source: 'second' });
  session.input(0, 1);
  reply({
    revision: 2,
    nodes: [
      { ...choice, options: ['Coach', 'Rail'] },
      { type: 'text', value: 'Hi' },
    ],
  });
  expect(failed).toHaveBeenCalledOnce();
});
test('a stalled worker is stopped independently of its own clock', () => {
  vi.useFakeTimers();
  try {
    const { session, failed, worker } = setup();
    session.install({ kind: 'full', revision: 1, source: 'first' });
    vi.advanceTimersByTime(15000);
    expect(failed).toHaveBeenCalledOnce();
    expect(failed).toHaveBeenCalledWith({ code: 'timeout', revision: 0 });
    expect(worker.terminate).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
test('a worker message error ends the session at the last committed revision', () => {
  const { session, reply, worker, failed, frame } = setup();
  session.install(init);
  reply(frame);
  session.input(0, 5);
  worker.onmessageerror?.call(worker, new MessageEvent('messageerror'));
  expect(failed).toHaveBeenCalledWith({ code: 'worker-failed', revision: 1 });
  expect(worker.terminate).toHaveBeenCalledOnce();
});
test('a single appended node merges with the existing host frame even when an edit races it', () => {
  const { session, worker, frame, reply, changed, failed } = setup();
  session.install({ kind: 'init', revision: 1, source: 'start' });
  reply(frame);
  const first = changed.mock.calls[0][0].nodes[0];
  session.install({ kind: 'append', revision: 2, source: 'component' });
  reply({ revision: 2, node: { type: 'text', value: 'ok' } });
  expect(changed.mock.calls[1][0].nodes[0]).toBe(first);
  session.install({ kind: 'append', revision: 3, source: 'component' });
  session.input(0, 7);
  reply({ revision: 3, node: { type: 'text', value: 'third' } });
  expect(worker.postMessage).toHaveBeenLastCalledWith({
    type: 'input',
    revision: 3,
    index: 0,
    value: 7,
  });
  expect(changed).toHaveBeenCalledTimes(2);
  expect(failed).not.toHaveBeenCalled();
  session.dispose();
});
test('an append cannot replace existing controls or escape validation', () => {
  for (const response of [
    {
      revision: 2,
      nodes: [
        { type: 'text', value: 'replacement' },
        { type: 'text', value: 'new' },
      ],
    },
    { revision: 2, node: { type: 'text', value: 3 } },
  ]) {
    const { session, frame, reply, failed } = setup();
    session.install({ kind: 'init', revision: 1, source: 'start' });
    reply(frame);
    session.install({ kind: 'append', revision: 2, source: 'component' });
    reply(response);
    expect(failed).toHaveBeenCalledOnce();
  }
});
test('merges selective updates in order, including changes hidden while another input is pending', () => {
  const { session, frame, reply, changed, failed } = setup();
  session.install({
    kind: 'init',
    selective: true,
    revision: 1,
    source: 'first',
  });
  reply(frame);
  session.install({ kind: 'append', revision: 2, source: 'second' });
  reply({ revision: 2, node: { type: 'toggle', label: 'Rush', value: 0 } });
  session.install({ kind: 'append', revision: 3, source: 'third' });
  reply({ revision: 3, node: { type: 'text', value: 'Static' } });
  const original = changed.mock.calls.at(-1)?.[0];
  session.input(0, 7);
  session.input(1, 1);
  reply({
    revision: 3,
    indices: [0],
    nodes: [{ ...frame.nodes[0], value: 7 }],
  });
  expect(changed).toHaveBeenCalledTimes(3);
  reply({
    revision: 3,
    indices: [1],
    nodes: [{ type: 'toggle', label: 'Rush', value: 1 }],
  });
  const final = changed.mock.calls.at(-1)?.[0];
  expect(final.nodes[0].value).toBe(7);
  expect(final.nodes[1].value).toBe(1);
  expect(final.nodes[2]).toBe(original.nodes[2]);
  expect(failed).not.toHaveBeenCalled();
  session.dispose();
});
test.each([
  { type: 'rejected', index: 0, conflictIndex: 0 },
  { type: 'rejected', index: 0, conflictIndex: 1 },
  { indices: [1], nodes: [{ type: 'text', value: 'new' }] },
  { indices: [0], nodes: [] },
  {
    indices: [0, 0],
    nodes: Array(2).fill({
      type: 'slider',
      label: 'A',
      value: 7,
      min: 0,
      max: 10,
    }),
  },
  { indices: [0], nodes: [{ type: 'text', value: 'changed type' }] },
  {
    indices: [0],
    nodes: [{ type: 'slider', label: 'A', min: 0, max: 1, value: 7 }],
  },
])('rejects malformed worker edits %#', (patch) => {
  const { session, reply, frame, failed } = setup();
  session.install({
    kind: 'init',
    selective: true,
    revision: 1,
    source: 'start',
  });
  reply(frame);
  session.input(0, 7);
  reply({ revision: 1, ...patch });
  expect(failed).toHaveBeenCalledOnce();
});
