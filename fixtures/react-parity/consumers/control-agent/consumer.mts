import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AIMessage,
  HumanMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import { createControlReplay } from '@threadplane/answer-ui/control-replay';
import {
  receiveControls,
  revision,
} from '@threadplane/middleware/answer-ui/receiver';
import {
  createAnswerUi,
  createControlAgent,
} from '@threadplane/middleware/langgraph';
import { z } from 'zod';

const previous = { id: 'answer', content: readFileSync('slider.md', 'utf8') };
const question = { id: 'next', content: 'How many pairs now?' };
const messages = [new AIMessage(previous), new HumanMessage(question)];
const original = JSON.stringify(messages);
const binding = {
  principal: 'user',
  deployment: 'app',
  worker: 'host',
  thread: 'one',
  branch: 'head',
  turn: question.id,
};
const source = { message: previous.id, revision: revision(previous.content) };
const claim = (value: number) => ({
  ...source,
  block: 0,
  controls: [{ label: 'Samples', value }],
});
const packet = {
  input: { messages: [{ ...question, role: 'user' }] },
  threadplane_answer_ui: {
    version: 1,
    settings: [claim(27)],
    rendered: { ...source, changed: true, controls: ['number'] },
  },
};

const replay = await createControlReplay();
const readings = replay(previous, claim(27));
assert.equal(readings?.controls[0].value, 27);
assert.deepEqual(readings?.outputs, [{ label: 'Pairs', value: '54' }]);
assert.equal(replay(previous, claim(-1)), undefined);

const ui = createAnswerUi({
  strict: true,
  allowedCapabilities: ['quantities'],
});
const Plan = z
  .strictObject({ task: z.literal('count') })
  .transform(({ task }) => ({ operation: task }));
const answer = createControlAgent({
  ui,
  planner: ui.extendPlan(Plan, z),
  replay,
});
const calls: string[] = [];
function checkInput(input: BaseMessage[]) {
  const parts = input.at(-1)?.content;
  assert.ok(Array.isArray(parts));
  assert.deepEqual(parts, [
    { type: 'text', text: question.content },
    { type: 'text', text: JSON.stringify({ untrusted_controls: readings }) },
  ]);
}

const reply = await receiveControls(
  packet,
  {
    enabled: true,
    transport: 'native',
    mode: 'answer-ui',
    prefix: {
      binding,
      ancestry: [binding.branch],
      messages: [
        { id: 'first', role: 'user', content: 'Show me pairs.' },
        { ...previous, role: 'assistant' },
      ],
      sources: [
        {
          ...source,
          binding: { ...binding, turn: 'first' },
          blocks: { 0: [{ label: 'Samples', kind: 'number' }] },
        },
      ],
    },
  },
  (controls) =>
    answer({
      controls,
      messages,
      async plan(input, schema) {
        calls.push('plan');
        checkInput(input);
        assert.deepEqual(schema.required, ['task', 'benefit', 'answerUi']);
        return {
          task: 'count',
          answerUi: { capabilities: ['quantities'] },
          benefit: { action: 'direct', change: null, observe: null },
        };
      },
      async write(input, business, diagnostics) {
        calls.push('write');
        checkInput(input);
        assert.match(input[0].text, /Answer directly/);
        assert.deepEqual(diagnostics.capabilities, ['quantities']);
        assert.equal(diagnostics.selectionCalls, 0);
        // The transformed Zod output is inferred, and expired plans are optional.
        const operation: 'count' | undefined = business?.operation;
        // @ts-expect-error The planner's private fields are not business fields.
        void business?.benefit;
        // @ts-expect-error The handle can expire during planning.
        business?.operation satisfies 'count';
        assert.equal(operation, 'count');
        return { text: '54 pairs' };
      },
    })
);
const text: string = reply.text;
// @ts-expect-error The result must retain the writer's concrete return type.
void reply.benefit;
assert.equal(text, '54 pairs');
assert.deepEqual(calls, ['plan', 'write']);
assert.equal(JSON.stringify(messages), original);
assert.ok(!('threadplane_answer_ui' in packet));
console.log(
  JSON.stringify({ reply, readings, digest: ui.prepare().diagnostics.digest })
);
