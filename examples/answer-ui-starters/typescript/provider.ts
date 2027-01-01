// Application-owned replay. Replace this file with your existing planner and unbound writer.
import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import type { PreparedAnswerUi } from '@threadplane/middleware/answer-ui';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import turns from '../turns.json';

export function providerFor(history: BaseMessage[]) {
  const question = history.findLast((m) => m.type === 'human');
  const turn = turns.find((t) => t.question === question?.text);
  if (!turn) throw Error('Use a question from turns.json.');
  const { expected, after, tool } = turn;
  return {
    pack: tool?.args,
    plan:
      turn.plan &&
      (async (schema: { properties: object }) => {
        assert.ok(
          'task' in schema.properties && 'answerUi' in schema.properties
        );
        return turn.plan;
      }),
    check(diagnostics: PreparedAnswerUi['diagnostics']) {
      assert.equal(diagnostics.catalogVersion, 1);
      assert.equal(diagnostics.digest.length, 64);
      assert.ok(diagnostics.instructionBytes > 0);
      assert.equal(diagnostics.source, expected.source);
      assert.equal(diagnostics.selectionCalls, 0);
      assert.deepEqual(diagnostics.capabilities, expected.capabilities);
      assert.deepEqual(diagnostics.rejections, expected.rejections ?? []);
    },
    writer: {
      async invoke(input: BaseMessage[]) {
        const [prompt, ...messages] = input;
        assert.equal(prompt.type, 'system');
        assert.ok(prompt.text.includes('answer-ui-v1'));
        if (turn.plan)
          assert.ok(
            prompt.text.startsWith('Packing task: ' + turn.plan.task + '\n')
          );
        assert.ok(!messages.some((m) => m.type === 'system'));
        if (after !== undefined)
          assert.equal(messages.at(-2)?.text, turns[after].answer);
        const last = messages.at(-1);
        if (tool) {
          const request = messages.at(-2);
          assert.ok(request instanceof AIMessage);
          const call = request.tool_calls?.[0];
          assert.equal(call?.name, tool.name);
          assert.deepEqual(call?.args, tool.args);
          assert.ok(
            last?.type === 'tool' &&
              'tool_call_id' in last &&
              last.tool_call_id === call?.id
          );
          assert.equal(last.text, tool.output);
        }
        return new AIMessage({
          id: randomUUID(),
          content: tool ? last!.text : turn.answer,
        });
      },
    },
  };
}
