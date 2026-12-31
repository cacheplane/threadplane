// Offline peer for test_sqlite_receiver.py. Only private stdin carries the test key.
import assert from 'node:assert/strict';
import { stdin } from 'node:process';
import { HumanMessage } from '@langchain/core/messages';
import {
  dequeueControls,
  queueControls,
  revision,
  SqliteControlStore,
} from '../../../libs/middleware/src/answer-ui/receiver/index.ts';

let input = '';
for await (const chunk of stdin.setEncoding('utf8')) input += chunk;
const { key, path, packet } = JSON.parse(input);
const binding = {
  principal: 'alice',
  deployment: 'dev',
  worker: 'worker',
  thread: 'thread-🎛',
  branch: 'head',
  turn: 'next',
};
const store = new SqliteControlStore({
  ...binding,
  path,
  key: Buffer.from(key, 'hex'),
  capacity: 1,
});
const messages = [
  { id: 'first', role: 'user', content: 'Show' },
  { id: 'answer', role: 'assistant', content: 'width\n' },
];
const source = {
  binding: { ...binding, turn: 'first' },
  message: 'answer',
  revision: revision(messages[1].content),
  blocks: {
    0: [
      { label: 'Width', kind: 'number' },
      { label: 'On', kind: 'toggle' },
      { label: 'Unit', kind: 'choice', options: ['cm', 'in'] },
    ],
  },
};
const setup = {
  store,
  enabled: true,
  mode: 'answer-ui',
  prefix: { binding, messages, ancestry: ['head'], sources: [source] },
};
const reply = await dequeueControls(
  packet,
  { ...setup, transport: 'native' },
  async (controls) => {
    assert.ok(!JSON.stringify(packet).includes('tp_ref'));
    if (!controls) return null;
    const [message] = controls.providerMessages([
      new HumanMessage({ id: 'next', content: 'Use' }),
    ]);
    const data = JSON.parse(message.content.at(-1).text).untrusted_controls;
    assert.equal(data.settings[0].controls[0].value, 731);
    const agui = {
      threadId: binding.thread,
      messages: [...messages, { id: 'next', role: 'user', content: 'Use' }],
      forwardedProps: { threadplane_answer_ui: data },
    };
    return queueControls(
      agui,
      { ...setup, transport: 'agui', deferred: true },
      (ref) => {
        assert.ok(ref);
        return structuredClone(agui);
      }
    );
  }
);
process.stdout.write(JSON.stringify(reply));
