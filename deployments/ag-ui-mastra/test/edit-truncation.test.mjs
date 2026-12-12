// An edit replaces its turn in Mastra memory.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { droppedByEdit, isRunnable } from '../edit-truncation.mjs';
import { startScriptedService } from './scripted-service.mjs';

const user = (id) => ({ id, role: 'user' });
const answer = (id) => ({ id, role: 'assistant' });
const thread = [user('u1'), answer('a1'), user('u2'), answer('a2')];

test('an ordinary send drops nothing', () => {
  assert.deepEqual(droppedByEdit([...thread, user('u3')], thread), []);
  assert.deepEqual(droppedByEdit([user('u1')], []), []);
});

test('editing the first message drops the whole thread', () => {
  assert.deepEqual(droppedByEdit([user('e1')], thread), [
    'u1',
    'a1',
    'u2',
    'a2',
  ]);
});

test('editing a later message keeps the turns before it', () => {
  assert.deepEqual(
    droppedByEdit([user('u1'), answer('a1'), user('e2')], thread),
    ['u2', 'a2']
  );
});

test('assistant and tool ids the thread stores differently do not matter', () => {
  const incoming = [
    user('u1'),
    answer('other'),
    { id: 't', role: 'tool' },
    user('e2'),
  ];
  assert.deepEqual(droppedByEdit(incoming, thread), ['u2', 'a2']);
});

test('a request that ends in a stored or non-user message is not an edit', () => {
  assert.deepEqual(droppedByEdit([user('u1')], thread), []);
  assert.deepEqual(droppedByEdit([user('u1'), answer('a1')], thread), []);
  assert.deepEqual(droppedByEdit([], thread), []);
});

test('only a request the bridge can run may forget anything', () => {
  const edited = { id: 'e1', role: 'user', content: 'hello' };
  const input = { threadId: 't', runId: 'r', messages: [edited] };
  assert.equal(isRunnable(input), true);
  assert.equal(isRunnable({ ...input, runId: undefined }), false);
  assert.equal(isRunnable({ ...input, threadId: '' }), false);
  assert.equal(isRunnable({ ...input, messages: [] }), false);
  assert.equal(
    isRunnable({ ...input, messages: [{ id: 'e1', role: 'user' }] }),
    false
  );
  assert.equal(
    isRunnable({ ...input, messages: [{ role: 'user', content: 'x' }] }),
    false
  );
  assert.equal(isRunnable(null), false);
});

let service;
before(async () => {
  service = await startScriptedService();
});
after(async () => {
  await service?.close();
});

async function run(threadId, runId, messages, extra = {}) {
  const res = await fetch(`${service.baseUrl}/agent/mastra`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-internal-token': service.token,
    },
    body: JSON.stringify({
      threadId,
      runId,
      state: {},
      messages,
      tools: [],
      context: [],
      forwardedProps: {},
      ...extra,
    }),
  });
  assert.equal(res.status, 200);
  const events = (await res.text())
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice(6)));
  assert.equal(events.at(-1).type, 'RUN_FINISHED');
  const id = events.find((event) => event.messageId)?.messageId;
  return { id, role: 'assistant', content: 'Hello there.' };
}

async function stored(threadId) {
  const { createMastra } = await import('../agents.mjs');
  const memory = await createMastra(`file:${process.env.AG_UI_MASTRA_DB_PATH}`)
    .getAgent('mastra')
    .getMemory();
  const { messages } = await memory.recall({
    threadId,
    resourceId: threadId,
    perPage: false,
  });
  return messages.map((message) => message.id);
}

test('the service forgets the turns an edit dropped', async () => {
  const u1 = { id: 'edit-u1', role: 'user', content: 'hello one' };
  const a1 = await run('edit-thread', 'r1', [u1]);
  const u2 = { id: 'edit-u2', role: 'user', content: 'hello two' };
  const a2 = await run('edit-thread', 'r2', [u1, a1, u2]);
  assert.deepEqual(await stored('edit-thread'), [
    'edit-u1',
    a1.id,
    'edit-u2',
    a2.id,
  ]);

  const e2 = { id: 'edit-e2', role: 'user', content: 'hello edited' };
  const a3 = await run('edit-thread', 'r3', [u1, a1, e2]);
  assert.deepEqual(await stored('edit-thread'), [
    'edit-u1',
    a1.id,
    'edit-e2',
    a3.id,
  ]);

  const e1 = { id: 'edit-e1', role: 'user', content: 'hello again' };
  const a4 = await run('edit-thread', 'r4', [e1]);
  assert.deepEqual(await stored('edit-thread'), ['edit-e1', a4.id]);
});

test('a malformed request leaves the thread alone', async () => {
  const u1 = { id: 'bad-u1', role: 'user', content: 'hello one' };
  const a1 = await run('bad-thread', 'r1', [u1]);
  // No run id and no content: it reads as an edit of the first message.
  await fetch(`${service.baseUrl}/agent/mastra`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-internal-token': service.token,
    },
    body: JSON.stringify({
      threadId: 'bad-thread',
      messages: [{ id: 'bad-new', role: 'user' }],
    }),
  }).then((res) => res.text());
  const kept = await stored('bad-thread');
  assert.deepEqual(kept.slice(0, 2), ['bad-u1', a1.id]);
});

test('an ordinary send keeps the thread', async () => {
  const u1 = { id: 'send-u1', role: 'user', content: 'hello one' };
  const a1 = await run('send-thread', 'r1', [u1]);
  const u2 = { id: 'send-u2', role: 'user', content: 'hello two' };
  const a2 = await run('send-thread', 'r2', [u1, a1, u2]);
  assert.deepEqual(await stored('send-thread'), [
    'send-u1',
    a1.id,
    'send-u2',
    a2.id,
  ]);
});
