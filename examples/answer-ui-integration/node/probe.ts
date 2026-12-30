// Standalone, offline regression control. Never expose this graph over HTTP.
import './offline';
import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import {
  AIMessage,
  HumanMessage,
  type BaseMessage,
} from '@langchain/core/messages';
import {
  Annotation,
  END,
  MemorySaver,
  MessagesAnnotation,
  START,
  StateGraph,
  UntrackedValueChannel,
} from '@langchain/langgraph';
import { Audit, digest } from './audit';
import { events } from './bridge';
import { graphRun } from './graph';
import { cube, panel, redemption } from './journeys';

async function negativeControl() {
  const marker = randomInt(10_000_000, 100_000_000);
  const saver = new MemorySaver();
  const audit = new Audit();
  const thread = randomUUID();
  const config = {
    configurable: { thread_id: thread },
    callbacks: [audit.localTracer()],
  };
  const state = Annotation.Root({
    ...MessagesAnnotation.spec,
    controls: new UntrackedValueChannel<number>(),
  });
  const graph = new StateGraph(state)
    .addNode('generate', () => ({ messages: [new AIMessage('Plain.')] }))
    .addEdge(START, 'generate')
    .addEdge('generate', END)
    .compile({ checkpointer: saver });
  graph.streamChannels = ['messages'];
  const output = await graph.invoke(
    { messages: [new HumanMessage('Follow up')], controls: marker },
    config
  );
  audit.inspect('output', output);
  const report = await audit.report(saver, thread, digest(marker));
  ok(report.starts > 0 && report.writes > 0);
  for (const surface of ['__start__', 'raw checkpoint', 'output', 'trace']) {
    ok(report.leaks.includes(surface), `Missed seeded leak in ${surface}`);
  }
  // Seed a pending write independently of the version-specific input leak.
  const checkpoint = await saver.getTuple(config);
  ok(checkpoint);
  await saver.putWrites(
    checkpoint.config,
    [['controls', marker]],
    randomUUID()
  );
  const seeded = await audit.report(saver, thread, digest(marker));
  ok(seeded.leaks.includes('pending writes'));
  ok(seeded.leaks.includes('raw writes'));
  deepStrictEqual((await audit.report(saver, thread, digest(1))).leaks, []);
}

async function safeControl() {
  const marker = randomInt(10_000_000, 100_000_000);
  const audit = new Audit();
  const saver = new MemorySaver();
  const thread = randomUUID();
  const observed: (string | null)[] = [];
  const broker = {
    redeem: async () => marker,
    observed: async (value: string | null) => {
      observed.push(value);
    },
  };
  for (const ref of [randomUUID(), undefined]) {
    const { graph, config, input } = graphRun(
      { thread, turn: randomUUID(), text: 'Follow up', ref },
      saver,
      broker,
      audit,
      new AbortController().signal
    );
    const output = await graph.invoke(input, config);
    audit.inspect('output', output);
    strictEqual(output.messages.at(-1)?.content, ref ? 'Applied.' : 'Plain.');
  }
  deepStrictEqual(observed, [digest(marker), null]);
  const report = await audit.report(saver, thread, digest(marker));
  strictEqual(report.starts, 2);
  ok(report.writes > 0);
  ok(report.traces >= 2, 'Expected local traces of both runs.');
  deepStrictEqual(report.leaks, []);
}

// Fail *after* the private request was parsed, then inspect what survived it.
async function interruptedStream(reason: 'cancel' | 'fail') {
  const marker = randomInt(10_000_000, 100_000_000);
  const thread = randomUUID();
  const saver = new MemorySaver();
  const audit = new Audit();
  const controller = new AbortController();
  let reachedWriter = false;
  const run = {
    thread,
    runId: randomUUID(),
    turn: randomUUID(),
    text: 'Follow up',
    ref: randomUUID(),
    agui: true,
  };
  const stream = events(
    run,
    saver,
    {
      redeem: async () => marker,
      observed: async (value) => {
        reachedWriter = value === digest(marker);
        if (reason === 'fail') throw new Error('Scripted failure');
        controller.abort();
      },
    },
    audit,
    controller.signal
  );
  await rejects(
    async () => {
      for await (const event of stream) audit.inspect('SSE', event);
    },
    (error) => {
      audit.inspect('errors', String(error));
      return (
        error instanceof Error &&
        (reason === 'fail'
          ? error.message.includes('Scripted failure')
          : controller.signal.aborted)
      );
    }
  );
  ok(reachedWriter);
  const report = await audit.report(saver, thread, digest(marker));
  ok(report.starts && report.writes);
  deepStrictEqual(report.leaks, []);
}

async function journey(
  prompts: string[],
  replies: string[],
  controls?: { value: number; saidSince: number }
) {
  const saver = new MemorySaver();
  const audit = new Audit();
  const thread = randomUUID();
  const observed: (string | null)[] = [];
  const transcript: string[] = [];
  for (const [index, text] of prompts.entries()) {
    const ref = controls && index === 2 ? randomUUID() : undefined;
    const { graph, config, input } = graphRun(
      { thread, turn: randomUUID(), text, ref },
      saver,
      {
        redeem: async (ticket) => {
          strictEqual(ticket, ref);
          return redemption.parse({ controls });
        },
        observed: async (value) => {
          observed.push(value);
        },
      },
      audit,
      new AbortController().signal
    );
    const output = await graph.invoke(input, config);
    transcript.push(text, replies[index]);
    deepStrictEqual(
      output.messages.map((m) => m.content),
      transcript
    );
    const state = await graph.getState(config);
    deepStrictEqual(
      state.values.messages.map((m: BaseMessage) => m.content),
      transcript
    );
  }
  deepStrictEqual(observed, [null, null, controls ? digest(731) : null]);
}

async function main() {
  await negativeControl();
  await safeControl();
  await interruptedStream('cancel');
  await interruptedStream('fail');
  await journey(cube.prompts, cube.replies);
  for (const { message, width, saidSince, expected } of panel.cases) {
    await journey(
      [panel.initial, message, panel.question],
      [panel.block, panel.acknowledgement, expected],
      { value: width, saidSince }
    );
  }
  ok(!redemption.safeParse({ controls: { value: 731, saidSince: 2 } }).success);
  ok(
    !redemption.safeParse({
      controls: { value: 731, saidSince: 0, extra: true },
    }).success
  );
  console.log(
    'Node controls passed for raw input, safe output, cancellation, failure, cube and panel journeys.'
  );
}

void main();
