// An edit replaces its turn in Mastra memory.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  droppedByEdit,
  droppedByRegenerate,
  isRunnable,
  nextSnapshots,
  replacedTurns,
  rewindTarget,
  snapshotKey,
  stateFrom,
} from '../edit-truncation.mjs';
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

test('a regenerate drops everything stored after its user message', () => {
  assert.deepEqual(
    droppedByRegenerate([user('u1'), answer('a1'), user('u2')], thread),
    ['a2']
  );
  assert.deepEqual(droppedByRegenerate([user('u1')], thread), [
    'a1',
    'u2',
    'a2',
  ]);
});

test('a send, a retry and a tool follow-up are not a regenerate', () => {
  // A fresh id.
  assert.deepEqual(droppedByRegenerate([...thread, user('u3')], thread), []);
  // A retry of a turn that stored no answer.
  assert.deepEqual(
    droppedByRegenerate([...thread, user('u3')], [...thread, user('u3')]),
    []
  );
  // A request that ends in a tool or an assistant message.
  assert.deepEqual(
    droppedByRegenerate([user('u1'), { id: 't', role: 'tool' }], thread),
    []
  );
  assert.deepEqual(droppedByRegenerate([user('u1'), answer('a1')], thread), []);
  // An assistant id sent as a user message.
  assert.deepEqual(droppedByRegenerate([user('a1')], thread), []);
  assert.deepEqual(droppedByRegenerate([], thread), []);
});

test('a replaced turn starts at the first dropped or the regenerated message', () => {
  assert.deepEqual(replacedTurns([user('u1'), answer('a1'), user('e2')], thread), {
    dropped: ['u2', 'a2'],
    from: 'u2',
  });
  assert.deepEqual(replacedTurns([user('u1'), answer('a1'), user('u2')], thread), {
    dropped: ['a2'],
    from: 'u2',
  });
  assert.deepEqual(replacedTurns([...thread, user('u3')], thread), {
    dropped: [],
    from: undefined,
  });
});

test('an edit rewinds to the record of the first turn it droppe', () => {
  const snapshots = { u1: null, u2: '{"a":1}', u3: '{"a":2}' };
  assert.deepEqual(rewindTarget(snapshots, ['u2', 'a2', 'u3', 'a3']), {
    value: '{"a":1}',
  });
  assert.deepEqual(rewindTarget(snapshots, ['u1', 'a1']), { value: null });
});

test('nothing dropped, or a turn with no record, rewinds nothing', () => {
  assert.equal(rewindTarget({ u1: null }, []), undefined);
  assert.equal(rewindTarget({ u1: null }, ['u2', 'a2']), undefined);
  assert.equal(rewindTarget({}, ['toString']), undefined);
  assert.equal(rewindTarget(undefined, ['u1']), undefined);
});

test('a turn records its starting value and dropped turns lose theirs', () => {
  const snapshots = { u1: null, u2: 'A', gone: 'B' };
  assert.deepEqual(nextSnapshots(snapshots, ['u1', 'u2'], 'u3', 'C'), {
    u1: null,
    u2: 'A',
    u3: 'C',
  });
  assert.deepEqual(nextSnapshots(snapshots, ['u1'], 'e2', 'A'), {
    u1: null,
    e2: 'A',
  });
  assert.deepEqual(nextSnapshots(undefined, [], 'u1', undefined), { u1: null });
});

test('a turn already recorded keeps its first record', () => {
  assert.deepEqual(nextSnapshots({ u1: 'A' }, ['u1'], 'u1', 'B'), { u1: 'A' });
});

test('working memory becomes the shared state object', () => {
  assert.deepEqual(stateFrom('{"packing_list":{"items":[]}}'), {
    packing_list: { items: [] },
  });
  assert.deepEqual(stateFrom(null), {});
  assert.deepEqual(stateFrom('# notes'), {});
  assert.deepEqual(stateFrom('[1]'), {});
  assert.deepEqual(stateFrom('null'), {});
});

let service;
before(async () => {
  service = await startScriptedService();
});
after(async () => {
  await service?.close();
});

async function post(threadId, runId, messages, extra = {}) {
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
  return (await res.text())
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice(6)));
}

async function run(threadId, runId, messages, extra = {}) {
  const events = await post(threadId, runId, messages, extra);
  assert.equal(events.at(-1).type, 'RUN_FINISHED');
  const id = events.find((event) => event.messageId)?.messageId;
  return { id, role: 'assistant', content: 'Hello there.' };
}

async function memoryOf() {
  const { createMastra } = await import('../agents.mjs');
  return createMastra(`file:${process.env.AG_UI_MASTRA_DB_PATH}`)
    .getAgent('mastra')
    .getMemory();
}

/** The thread's stored working memory, parsed; null when there is none. */
async function workingMemory(threadId) {
  const memory = await memoryOf();
  const value = await memory.getWorkingMemory({
    threadId,
    resourceId: threadId,
  });
  return value ? JSON.parse(value) : null;
}

/** The ids of the turns the thread holds a working-memory record for. */
async function recorded(threadId) {
  const store = await (await memoryOf()).storage.getStore('memory');
  const resource = await store.getResourceById({ resourceId: threadId });
  return Object.keys(resource?.metadata?.[snapshotKey(threadId)] ?? {});
}

const tent = { name: 'tent', qty: 1 };
const bag = { name: 'sleeping bag', qty: 2 };
const stove = { name: 'stove', qty: 1 };
const list = (...items) => ({
  packing_list: { title: 'Yosemite Weekend', items },
});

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

test('an edit puts working memory back as it was before the dropped turn', async () => {
  const thread = 'wm-thread';
  const u1 = { id: 'wm-u1', role: 'user', content: 'start a packing list' };
  const a1 = await run(thread, 'r1', [u1]);
  assert.deepEqual(await workingMemory(thread), list(tent, bag));

  const u2 = { id: 'wm-u2', role: 'user', content: 'add a stove' };
  await run(thread, 'r2', [u1, a1, u2], { state: list(tent, bag) });
  assert.deepEqual(await workingMemory(thread), list(tent, bag, stove));
  assert.deepEqual(await recorded(thread), ['wm-u1', 'wm-u2']);

  // The client still holds the list the dropped turn wrote, and sends it.
  const e2 = { id: 'wm-e2', role: 'user', content: 'hello instead' };
  const events = await post(thread, 'r3', [u1, a1, e2], {
    state: list(tent, bag, stove),
  });
  assert.equal(events.at(-1).type, 'RUN_FINISHED');
  assert.deepEqual(await workingMemory(thread), list(tent, bag));
  // The client is told the restored state right after the run starts.
  assert.equal(events[0].type, 'RUN_STARTED');
  assert.deepEqual(events[1], {
    type: 'STATE_SNAPSHOT',
    snapshot: list(tent, bag),
  });
  assert.deepEqual(await recorded(thread), ['wm-u1', 'wm-e2']);

  // An edit of the first message goes back to no working memory at all.
  const e1 = { id: 'wm-e1', role: 'user', content: 'hello from the top' };
  const first = await post(thread, 'r4', [e1], { state: list(tent, bag) });
  assert.equal(first.at(-1).type, 'RUN_FINISHED');
  assert.equal(await workingMemory(thread), null);
  assert.deepEqual(first[1], { type: 'STATE_SNAPSHOT', snapshot: {} });
  assert.deepEqual(await recorded(thread), ['wm-e1']);
});

test('an edited turn that changes the list starts from the restored one', async () => {
  const thread = 'wm-redo-thread';
  const u1 = { id: 'redo-u1', role: 'user', content: 'hello one' };
  const a1 = await run(thread, 'r1', [u1]);
  const u2 = { id: 'redo-u2', role: 'user', content: 'add a stove' };
  await run(thread, 'r2', [u1, a1, u2]);
  assert.deepEqual(await workingMemory(thread), list(tent, bag, stove));

  const e2 = { id: 'redo-e2', role: 'user', content: 'start a packing list' };
  await run(thread, 'r3', [u1, a1, e2], { state: list(tent, bag, stove) });
  assert.deepEqual(await workingMemory(thread), list(tent, bag));
});

test('an ordinary send leaves working memory alone', async () => {
  const thread = 'wm-send-thread';
  const u1 = { id: 'wms-u1', role: 'user', content: 'start a packing list' };
  const a1 = await run(thread, 'r1', [u1]);
  const u2 = { id: 'wms-u2', role: 'user', content: 'hello two' };
  const events = await post(thread, 'r2', [u1, a1, u2], {
    state: list(tent, bag),
  });
  assert.equal(events.at(-1).type, 'RUN_FINISHED');
  assert.notEqual(events[1].type, 'STATE_SNAPSHOT');
  assert.deepEqual(await workingMemory(thread), list(tent, bag));
  assert.deepEqual(await recorded(thread), ['wms-u1', 'wms-u2']);
});

test('a malformed request and a resume leave working memory alone', async () => {
  const thread = 'wm-guard-thread';
  const u1 = { id: 'wmg-u1', role: 'user', content: 'start a packing list' };
  const a1 = await run(thread, 'r1', [u1]);
  const u2 = { id: 'wmg-u2', role: 'user', content: 'add a stove' };
  await run(thread, 'r2', [u1, a1, u2]);

  // No run id: it reads as an edit of the first message.
  await fetch(`${service.baseUrl}/agent/mastra`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-internal-token': service.token,
    },
    body: JSON.stringify({
      threadId: thread,
      messages: [{ id: 'wmg-bad', role: 'user', content: 'hello' }],
    }),
  }).then((res) => res.text());
  assert.deepEqual(await workingMemory(thread), list(tent, bag, stove));

  // A resume shaped like an edit of the second message.
  const edit = [u1, a1, { id: 'wmg-e2', role: 'user', content: 'hello' }];
  await post(thread, 'r3', edit, {
    forwardedProps: { command: { resume: { approved: true } } },
  });
  await post(thread, 'r4', edit, { resume: [] });
  assert.deepEqual(await workingMemory(thread), list(tent, bag, stove));
  assert.deepEqual(await recorded(thread), ['wmg-u1', 'wmg-u2']);
});

test('a turn stored without a record keeps working memory on an edit', async () => {
  const thread = 'wm-legacy-thread';
  const u1 = { id: 'wml-u1', role: 'user', content: 'start a packing list' };
  const a1 = await run(thread, 'r1', [u1]);
  const u2 = { id: 'wml-u2', role: 'user', content: 'add a stove' };
  await run(thread, 'r2', [u1, a1, u2]);
  // As a thread from before records were kept.
  const store = await (await memoryOf()).storage.getStore('memory');
  await store.updateResource({
    resourceId: thread,
    metadata: { [snapshotKey(thread)]: {} },
  });

  const e2 = { id: 'wml-e2', role: 'user', content: 'hello instead' };
  const events = await post(thread, 'r3', [u1, a1, e2]);
  assert.equal(events.at(-1).type, 'RUN_FINISHED');
  assert.notEqual(events[1].type, 'STATE_SNAPSHOT');
  assert.deepEqual(await workingMemory(thread), list(tent, bag, stove));
  assert.deepEqual(await stored(thread).then((ids) => ids.slice(0, 3)), [
    'wml-u1',
    a1.id,
    'wml-e2',
  ]);
});

test('a regenerate replaces the answer and every later turn', async () => {
  const thread = 'regen-thread';
  const u1 = { id: 'regen-u1', role: 'user', content: 'hello one' };
  const a1 = await run(thread, 'r1', [u1]);
  const u2 = { id: 'regen-u2', role: 'user', content: 'hello two' };
  const a2 = await run(thread, 'r2', [u1, a1, u2]);

  // The last answer: the user message stays, stored once.
  const a3 = await run(thread, 'r3', [u1, a1, u2]);
  assert.notEqual(a3.id, a2.id);
  assert.deepEqual(await stored(thread), ['regen-u1', a1.id, 'regen-u2', a3.id]);

  // An earlier answer: everything after its user message goes.
  const a4 = await run(thread, 'r4', [u1]);
  assert.deepEqual(await stored(thread), ['regen-u1', a4.id]);
  assert.deepEqual(await recorded(thread), ['regen-u1']);
});

test('a regenerate puts working memory back as it was before its turn', async () => {
  const thread = 'regen-wm-thread';
  const lantern = { name: 'lantern', qty: 1 };
  const u1 = { id: 'rwm-u1', role: 'user', content: 'start a packing list' };
  const a1 = await run(thread, 'r1', [u1]);
  const u2 = { id: 'rwm-u2', role: 'user', content: 'add a lantern' };
  const a2 = await run(thread, 'r2', [u1, a1, u2], { state: list(tent, bag) });
  assert.deepEqual(await workingMemory(thread), list(tent, bag, lantern));

  // The scripted model writes the lantern once: this run writes nothing, so
  // what is stored afterwards is what the regenerate restored.
  const events = await post(thread, 'r3', [u1, a1, u2], {
    state: list(tent, bag, lantern),
  });
  assert.equal(events.at(-1).type, 'RUN_FINISHED');
  assert.deepEqual(events[1], {
    type: 'STATE_SNAPSHOT',
    snapshot: list(tent, bag),
  });
  assert.deepEqual(await workingMemory(thread), list(tent, bag));
  const ids = await stored(thread);
  assert.deepEqual(ids.slice(0, 3), ['rwm-u1', a1.id, 'rwm-u2']);
  assert.equal(ids.includes(a2.id), false);
  assert.equal(ids.filter((id) => id === 'rwm-u2').length, 1);
  assert.deepEqual(await recorded(thread), ['rwm-u1', 'rwm-u2']);
});

test('requests that are not a regenerate keep the thread', async () => {
  const thread = 'regen-guard-thread';
  const u1 = { id: 'rg-u1', role: 'user', content: 'start a packing list' };
  const a1 = await run(thread, 'r1', [u1]);
  const u2 = { id: 'rg-u2', role: 'user', content: 'add a stove' };
  const a2 = await run(thread, 'r2', [u1, a1, u2]);
  const all = ['rg-u1', a1.id, 'rg-u2', a2.id];
  const head = async () => (await stored(thread)).slice(0, all.length);
  const filtered = async () =>
    (await stored(thread)).filter((id) => all.includes(id));

  // Malformed: no run id.
  await fetch(`${service.baseUrl}/agent/mastra`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-internal-token': service.token,
    },
    body: JSON.stringify({ threadId: thread, messages: [u1] }),
  }).then((res) => res.text());
  assert.deepEqual(await stored(thread), all);

  // A resume shaped like a regenerate of the first answer.
  await post(thread, 'r3', [u1], {
    forwardedProps: { command: { resume: { approved: true } } },
  });
  await post(thread, 'r4', [u1], { resume: [] });
  assert.deepEqual(await filtered(), all);

  // A client-tool follow-up: the request ends in a tool message.
  await post(thread, 'r5', [
    u1,
    { id: 'rg-tool', role: 'tool', toolCallId: 'rg-call', content: 'done' },
  ]);
  assert.deepEqual(await filtered(), all);
  assert.deepEqual(await head(), all);
  assert.deepEqual(await workingMemory(thread), list(tent, bag, stove));
  assert.deepEqual(await recorded(thread), ['rg-u1', 'rg-u2']);
});

test('a retry of a turn that stored no answer drops nothing', async () => {
  const thread = 'retry-thread';
  const u1 = { id: 'retry-u1', role: 'user', content: 'start a packing list' };
  const a1 = await run(thread, 'r1', [u1]);
  const u2 = { id: 'retry-u2', role: 'user', content: 'add a stove' };
  const a2 = await run(thread, 'r2', [u1, a1, u2]);
  // As a run that failed after its user message was stored.
  const all = await stored(thread);
  const at = all.indexOf('retry-u2');
  await (await memoryOf()).deleteMessages(all.slice(at + 1));
  assert.deepEqual(await stored(thread), ['retry-u1', a1.id, 'retry-u2']);

  const events = await post(thread, 'r3', [u1, a1, u2]);
  assert.equal(events.at(-1).type, 'RUN_FINISHED');
  // No rewind: the client is not sent the state from before the turn. (The
  // bridge's own snapshot of the list being written does follow.)
  assert.notDeepEqual(events[1], {
    type: 'STATE_SNAPSHOT',
    snapshot: list(tent, bag),
  });
  const ids = await stored(thread);
  assert.deepEqual(ids.slice(0, 3), ['retry-u1', a1.id, 'retry-u2']);
  assert.equal(ids.filter((id) => id === 'retry-u2').length, 1);
  assert.equal(ids.includes(a2.id), false);
  assert.ok(ids.length > 3);
  assert.deepEqual(await workingMemory(thread), list(tent, bag, stove));
});

/** The text of every message in the last request the model was sent. */
function lastModelInput() {
  const { input } = service.modelRequests().at(-1);
  return (Array.isArray(input) ? input : [])
    .filter((item) => item.role === 'user' || item.role === 'assistant')
    .map((item) =>
      typeof item.content === 'string'
        ? item.content
        : (item.content ?? []).map((part) => part.text ?? '').join('')
    );
}

test('a regenerate and an edit keep a stopped answer only the client held', async () => {
  const thread = 'stopped-thread';
  const u1 = { id: 'stop-u1', role: 'user', content: 'hello one' };
  const a1 = await run(thread, 'r1', [u1]);
  // As a run the user stopped mid-answer: its user message is stored, its
  // answer is not, and the client alone holds the partial text.
  await (await memoryOf()).deleteMessages([a1.id]);
  assert.deepEqual(await stored(thread), ['stop-u1']);
  const partial = { id: 'stop-a1', role: 'assistant', content: 'partial answer' };

  const u2 = { id: 'stop-u2', role: 'user', content: 'hello two' };
  const a2 = await run(thread, 'r2', [u1, partial, u2]);
  assert.deepEqual(lastModelInput(), ['hello one', 'partial answer', 'hello two']);

  const a3 = await run(thread, 'r3', [u1, partial, u2]);
  assert.notEqual(a3.id, a2.id);
  assert.deepEqual(lastModelInput(), ['hello one', 'partial answer', 'hello two']);
  assert.deepEqual(await stored(thread), ['stop-u1', 'stop-a1', 'stop-u2', a3.id]);

  const e2 = { id: 'stop-e2', role: 'user', content: 'hello edited' };
  const a4 = await run(thread, 'r4', [u1, partial, e2]);
  assert.deepEqual(lastModelInput(), [
    'hello one',
    'partial answer',
    'hello edited',
  ]);
  assert.deepEqual(await stored(thread), ['stop-u1', 'stop-a1', 'stop-e2', a4.id]);
});
