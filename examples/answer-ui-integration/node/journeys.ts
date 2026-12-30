import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { BaseMessage } from '@langchain/core/messages';
import { createAnswerUi } from '@threadplane/middleware/answer-ui';
import { answerUiMessages } from '@threadplane/middleware/langgraph';
import { z } from 'zod';
import cube from '../cube.json';

export { cube };
export const panel = JSON.parse(
  readFileSync('fixtures/generative-ui/answer-ui-trajectory.json', 'utf8')
) as {
  initial: string;
  block: string;
  acknowledgement: string;
  question: string;
  cases: {
    message: string;
    width: number;
    sliderFirst: boolean;
    saidSince: number;
    expected: string;
  }[];
};

const ui = createAnswerUi();
const planner = ui.extendPlan(z.strictObject({ subject: z.string() }), z);
const panelControl = z.strictObject({
  value: z.literal(731),
  saidSince: z.union([z.literal(0), z.literal(1)]),
});
export type PanelControl = z.infer<typeof panelControl>;
export const redemption = z.union([
  z.strictObject({ value: z.int() }).transform(({ value }) => value),
  z
    .strictObject({ controls: panelControl })
    .transform(({ controls }) => controls),
]);

export function isPanelQuestion(messages: BaseMessage[]) {
  return (
    messages.length === 5 &&
    messages[0].content === panel.initial &&
    messages[1].content === panel.block &&
    panel.cases.some((c) => c.message === messages[2].content) &&
    messages[3].content === panel.acknowledgement &&
    messages[4].content === panel.question
  );
}

// The scripted planner runs before the private provider copy is made. Only
// the ordinary user and assistant history passes through middleware.
export function writerMessages(messages: BaseMessage[]) {
  const first = messages[0].content;
  if (first !== cube.prompts[0] && first !== panel.initial)
    return [...messages];
  assert.ok([1, 3, 5].includes(messages.length));
  const turn = (messages.length - 1) / 2;
  const decision =
    first === cube.prompts[0]
      ? planner.parse({
          subject: 'space',
          answerUi: { capabilities: cube.selections[turn] },
        })
      : undefined;
  const prepared = ui.prepare({ selection: decision?.selection });
  assert.equal(
    prepared.diagnostics.source,
    first === panel.initial ? 'core' : 'plan'
  );
  assert.deepEqual(
    prepared.capabilities,
    first === panel.initial || turn === 1 ? [] : ['geometry']
  );
  assert.deepEqual(prepared.diagnostics.rejections, []);
  assert.equal(prepared.diagnostics.selectionCalls, 0);
  const request = answerUiMessages({ messages, prepared });
  assert.equal(request[0].type, 'system');
  assert.equal(request[0].content, prepared.instructions);
  assert.deepEqual(request.slice(1), messages);
  return request;
}

// Inspect the same augmented messages a provider would see, including the
// actual typed cut or panel width from the previous turn.
export function journeyAnswer(request: BaseMessage[], controls: unknown) {
  const turn = request.length / 2 - 1;
  assert.deepEqual(
    request.map((m) => m.type),
    ['system', 'human', 'ai', 'human', 'ai', 'human'].slice(0, request.length)
  );
  const [, initial, first, middle, second, last] = request;
  if (initial.content === cube.prompts[0]) {
    assert.ok(controls === undefined);
    assert.equal(request[0].text.includes('slice: {offset?:N}'), turn !== 1);
    assert.deepEqual(
      request.filter((m) => m.type === 'human').map((m) => m.content),
      cube.prompts.slice(0, turn + 1)
    );
    assert.deepEqual(
      request.filter((m) => m.type === 'ai').map((m) => m.content),
      cube.replies.slice(0, turn)
    );
    if (turn > 0) {
      assert.match(middle.text, /c = 2\.25\? One digit, please\.$/);
      assert.equal(cube.replies[1], '3');
      if (turn === 2) assert.ok(cube.replies[turn].includes('offset={2.25}'));
    }
    return cube.replies[turn];
  }
  assert.equal(initial.content, panel.initial);
  if (turn < 2) assert.ok(controls === undefined);
  if (turn === 0) return panel.block;
  assert.equal(first.content, panel.block);
  assert.ok(panel.cases.some((c) => c.message === middle.content));
  if (turn === 1) return panel.acknowledgement;
  assert.equal(second.content, panel.acknowledgement);
  assert.ok(Array.isArray(last.content) && last.content.length === 2);
  assert.deepEqual(last.content[0], { type: 'text', text: panel.question });
  const parsed = panelControl.safeParse(controls);
  assert.ok(parsed.success, 'Expected a verified panel width and recency.');
  const { value, saidSince } = parsed.data;
  const typed = /^Use (\d+) px per panel\.$/.exec(middle.text);
  return String(3 * (typed && saidSince ? Number(typed[1]) : value));
}
