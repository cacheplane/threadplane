/**
 * From the repo root:
 * TSX_TSCONFIG_PATH=tsconfig.base.json node --import tsx apps/website/chat-gallery/capture-cafe.mjs
 *
 * The SDK sends both requests and runs the quickstart handler. Only the
 * agent's SSE replies are fixtures. No server, model or credentials needed.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createSession } from '@threadplane/ag-ui';

const question = 'Where can I get coffee nearby? Use getCafe.';
const toolCallId = 'call_getCafe_1';
const frames = [];

// Both articles publish the same executable, dependency-free café module.
function cafeSource(framework) {
  const path = `../content/docs/${framework}/getting-started/quickstart.mdx`;
  const doc = readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.ok(doc.includes(question));
  const source = doc.match(/^export const tools = \{[\s\S]*?^};/m)?.[0];
  assert.ok(source, `Missing café tools in ${path}`);
  return source;
}

const source = cafeSource('angular');
assert.equal(source, cafeSource('react'));
const { tools } = await import(
  `data:text/javascript,${encodeURIComponent(source)}`
);

// Keep the wire format, including the JSON string in the tool message.
// Omit generated IDs, headers, timing and delivery metadata.
function transcript(messages) {
  return messages.map(
    ({ role, content, toolCalls, toolCallIds, toolCallId }) => ({
      role,
      content,
      toolCalls,
      toolCallIds,
      toolCallId,
    })
  );
}

function agentReply(messages) {
  if (messages.length === 1) {
    assert.equal(messages[0].content, question);
    return [
      { type: 'TOOL_CALL_START', toolCallId, toolCallName: 'getCafe' },
      { type: 'TOOL_CALL_ARGS', toolCallId, delta: '{}' },
      { type: 'TOOL_CALL_END', toolCallId },
    ];
  }

  assert.equal(messages.length, 3);
  assert.equal(messages[1].toolCalls[0].id, toolCallId);
  assert.equal(messages[2].role, 'tool');
  assert.equal(messages[2].toolCallId, toolCallId);
  const cafe = JSON.parse(messages[2].content);
  const [call] = session.getSnapshot().toolCalls;
  assert.equal(call.status, 'complete');
  assert.deepEqual(cafe, call.result);
  const messageId = 'reply';
  const delta = `You can get a $${cafe.price} coffee at ${cafe.name}, ${cafe.address}.`;
  return [
    { type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId, delta },
    { type: 'TEXT_MESSAGE_END', messageId },
  ];
}

async function fixture(url, init) {
  const request = new Request(url, init);
  const { threadId, runId, tools, messages } = await request.json();
  const path = new URL(request.url).pathname;
  assert.equal(request.method, 'POST');
  assert.equal(tools[0].name, 'getCafe');
  frames.push({
    label:
      messages.length === 1 ? 'Send the tool definition' : 'Send the result',
    event: 'http.request',
    state: {
      method: request.method,
      path,
      tools,
      messages: transcript(messages),
    },
  });
  const events = [
    { type: 'RUN_STARTED', threadId, runId },
    ...agentReply(messages),
    { type: 'RUN_FINISHED', threadId, runId },
  ];
  return new Response(
    events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
    {
      headers: { 'content-type': 'text/event-stream' },
    }
  );
}

const session = createSession(
  { url: 'http://127.0.0.1:8000/agent', fetch: fixture },
  tools
);
let previousStatus;
const unsubscribe = session.subscribe(() => {
  const [call] = session.getSnapshot().toolCalls;
  if (!call || call.status === previousStatus) return;
  previousStatus = call.status;
  if (call.status === 'running') {
    frames.push({ label: 'Call getCafe', event: 'tool.call', state: call });
  } else if (call.status === 'complete') {
    frames.push({
      label: 'Read the saved café',
      event: 'tool.result',
      state: call,
    });
  }
});

try {
  const outcome = await session.submit(question);
  assert.equal(outcome, 'success');
  const messages = transcript(session.getSnapshot().messages);
  assert.equal(messages.at(-1).role, 'assistant');
  frames.push({
    label: 'Finish the reply',
    event: 'turn.complete',
    state: { outcome, messages },
  });
} finally {
  unsubscribe();
  await session.dispose();
}

assert.deepEqual(
  frames.map(({ event }) => event),
  ['http.request', 'tool.call', 'tool.result', 'http.request', 'turn.complete']
);
const destination = new URL(
  '../src/components/workbench/cafe-recording.json',
  import.meta.url
);
writeFileSync(destination, JSON.stringify(frames, null, 2) + '\n');
