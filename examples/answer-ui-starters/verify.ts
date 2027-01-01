import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSession as agUi } from '@threadplane/ag-ui';
import { compileMessage } from '@threadplane/answer-ui/compiler';
import type { AgentSession } from '@threadplane/core';
import { createSession as native } from '@threadplane/langgraph';
import turns from './turns.json';

export async function replay(transport: 'native' | 'ag-ui', url: string) {
  const session: AgentSession =
    transport === 'native'
      ? native({
          apiUrl: url,
          assistantId: 'chat',
          telemetry: false,
          clientOptions: { maxRetries: 0 },
        })
      : agUi({ url: url + '/agent', threadId: randomUUID(), telemetry: false });

  const snapshots: string[] = [];
  const off = session.subscribe(() =>
    snapshots.push(JSON.stringify(session.getSnapshot()))
  );
  try {
    assert.equal(session.answerUiControls, undefined);
    const questions: string[] = [];
    for (const { question, answer, expected, tool } of turns) {
      questions.push(question);
      const status = await session.submit(question);
      const { messages, toolCalls, error } = session.getSnapshot();
      assert.equal(status, 'success', error?.message ?? question);
      assert.deepEqual(
        messages.filter((m) => m.role === 'user').map((m) => m.content),
        questions
      );
      const reply = messages.at(-1);
      assert.ok(
        reply?.id && reply.role === 'assistant',
        JSON.stringify(messages.slice(-4))
      );
      assert.equal(reply.content, answer);
      assert.equal(compileMessage(reply.content).length, expected.blocks);
      if (tool) {
        assert.equal(toolCalls.length, 1);
        const [call] = toolCalls;
        assert.equal(call.name, tool.name);
        assert.deepEqual(call.args, tool.args);
        assert.ok(call.status === 'complete');
        assert.equal(String(call.result), tool.output);
      }
      console.log(
        '  ✓',
        question,
        '→',
        expected.source,
        expected.blocks ? 'calculator' : reply.content
      );
    }
    assert.doesNotMatch(
      snapshots.join('\n'),
      /Respond in Markdown|selectionCalls|instructionBytes|threadplane_answer_ui|untrusted_controls|tp_ref/
    );
  } finally {
    off();
    await session.dispose();
  }
}
