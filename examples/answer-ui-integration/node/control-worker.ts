import './offline';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EventEmitter, once } from 'node:events';
import {
  AIMessage,
  HumanMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import {
  END,
  MemorySaver,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { createControlReplay } from '@threadplane/answer-ui/control-replay';
import {
  dequeueControls,
  SqliteControlStore,
  type VerifiedControls,
} from '@threadplane/middleware/answer-ui/receiver';
import {
  createAnswerUi,
  createControlAgent,
} from '@threadplane/middleware/langgraph';
import { z } from 'zod';
import { history, type Job } from '../control-fixture';
import { Audit, digest } from './audit';

const {
  path,
  key,
  probes,
  jobs,
}: { path: string; key: string; probes: string[]; jobs: Job[] } = JSON.parse(
  readFileSync(0, 'utf8')
);
const ui = createAnswerUi();
const agent = createControlReplay().then((replay) =>
  createControlAgent({
    ui,
    planner: ui.extendPlan(z.strictObject({ task: z.string() }), z),
    replay,
  })
);

async function run({ transport, action, packet }: Job) {
  const respond = await agent;
  const prefix = history('node', action === 'sibling' ? 'other' : 'head');
  const { thread, branch, turn } = prefix.binding;
  const store = new SqliteControlStore({
    path,
    key: Buffer.from(key, 'hex'),
    worker: 'node',
    deployment: 'local',
    clock: () => (action === 'expired' ? 60_000 : 0),
  });
  const carrier = transport === 'native' ? packet.input : packet.forwardedProps;
  const ref = (carrier as { tp_ref: string }).tp_ref;
  const leaks = new Set<string>();
  const observed = new EventEmitter();
  const started = once(observed, 'stream');
  const traced = once(observed, 'trace');
  function markers(text: string) {
    return [...text.matchAll(/(?=(\d{8}))/g)]
      .map((match) => digest(match[1]))
      .filter((key) => probes.includes(key));
  }
  const audit = new (class extends Audit {
    override inspect(surface: string, data: unknown) {
      const text =
        data instanceof Uint8Array
          ? Buffer.from(data).toString()
          : JSON.stringify(data) ?? '';
      if (
        text.includes(ref) ||
        /tp_ref|threadplane_answer_ui|untrusted_controls/.test(text) ||
        markers(text).length
      )
        leaks.add(surface);
      observed.emit(surface);
    }
  })();
  const calls: (string | null)[] = [];
  function provider(input: BaseMessage[]) {
    const last = input.at(-1)?.content;
    if (!Array.isArray(last)) {
      audit.inspect('ordinary provider', input);
      calls.push(null);
      return;
    }
    assert.ok(last.length === 2 && typeof last[1].text === 'string');
    const { controls, outputs } = JSON.parse(last[1].text).untrusted_controls;
    assert.equal(controls.length, 3);
    assert.equal(outputs.length, 1);
    const values = controls.map((field: { value: unknown }) => field.value);
    // Prove the public leak detector catches both markers exactly once in each private copy.
    assert.deepEqual(markers(JSON.stringify(input.map((m) => m.content))), [
      digest(String(values[0])),
      digest(outputs[0].value),
    ]);
    calls.push(digest(JSON.stringify([...values, outputs[0].value])));
    return String(values[0]);
  }
  const saver = new MemorySaver();
  const controller = new AbortController();
  const context = {
    threadId: thread,
    branchId: branch,
    turnId: turn,
    invocationId: 'test',
    expiresAt: Date.now() + 60_000,
  };
  let handle: VerifiedControls | undefined;
  const messages = [
    new HumanMessage(prefix.messages[0]),
    new AIMessage(prefix.messages[1]),
  ];
  let events = 0;
  try {
    await dequeueControls(
      packet,
      { transport, prefix, store, enabled: true, mode: 'answer-ui' },
      async (controls) => {
        handle = controls;
        audit.inspect('dequeued packet', packet);
        const request = transport === 'native' ? packet.input : packet;
        const last = (
          request as { messages: { id: string; content: string }[] }
        ).messages.at(-1);
        assert.ok(last);
        messages.push(new HumanMessage(last));
        const graph = new StateGraph(MessagesAnnotation)
          .addNode('answer', async ({ messages }) => {
            const reply = await respond({
              messages,
              controls,
              context,
              async plan(input, schema) {
                audit.inspect('schema', schema);
                const value = provider(input);
                if (action === 'cancel') {
                  await started;
                  controller.abort();
                  controller.signal.throwIfAborted();
                }
                if (action === 'expire-plan') context.expiresAt = 0;
                return {
                  task: action === 'expire-plan' ? value : 'count',
                  answerUi: null,
                  benefit: value
                    ? { action: 'direct', change: null, observe: null }
                    : null,
                };
              },
              async write(input, plan, diagnostics) {
                audit.inspect('writer plan and diagnostics', [
                  plan,
                  diagnostics,
                ]);
                assert.equal(
                  plan?.task,
                  action === 'expire-plan' ? undefined : 'count'
                );
                return new AIMessage(provider(input) ? 'Applied.' : 'Plain.');
              },
            });
            return { messages: [reply] };
          })
          .addEdge(START, 'answer')
          .addEdge('answer', END)
          .compile({ checkpointer: saver });
        const config = {
          configurable: { thread_id: thread },
          signal: controller.signal,
          callbacks: [
            audit.localTracer(),
            {
              handleChainStart: (_chain: unknown, input: unknown) =>
                audit.inspect('callback input', input),
              handleChainEnd: (output: unknown) =>
                audit.inspect('callback output', output),
              handleChainError: (error: Error) =>
                audit.inspect('callback error', error.message),
            },
          ],
        };
        for await (const event of await graph.stream(
          { messages },
          { ...config, streamMode: 'values' }
        )) {
          events++;
          audit.inspect('stream', event);
        }
        audit.inspect('state', await graph.getState(config));
      }
    );
    assert.notEqual(action, 'cancel');
  } catch (error) {
    if (!controller.signal.aborted || action !== 'cancel') throw error;
    audit.inspect('cancellation', String(error));
    // The stream can reject before LangGraph drains the error callbacks.
    await traced;
  }
  if (handle) assert.ok(handle.providerMessages(messages) === messages);
  const report = await audit.report(saver, thread, probes[0]);
  assert.ok(
    events && report.checkpoints && report.writes && report.traces,
    JSON.stringify({ transport, action, events, report })
  );
  assert.deepEqual([...leaks], []);
  return calls;
}

async function main() {
  const results = [];
  for (const job of jobs) results.push(await run(job));
  console.log(JSON.stringify(results));
}
void main();
