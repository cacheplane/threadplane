import { afterEach, describe, expect, it } from 'vitest';
import { completeDelivery, type Message } from '@threadplane/core';
import { controlledSession } from './testing/controlled-session';
import { saved } from './testing/checkpoint-fixture';
import { initialMessageState, reduceMessages } from './message-reducer';
import {
  finalizeProjection,
  projectStream,
  type StreamProjection,
} from './stream-projection';
import type { StreamEvent } from './transport.types';

const human = (id: string, content = id) => ({ type: 'human', id, content });
const ai = (id: string, content = id, calls?: string[]) => ({
  type: 'ai',
  id,
  content,
  ...(calls && {
    tool_calls: calls.map((call) => ({ id: call, name: 'look', args: {} })),
  }),
});
const system = (id: string) => ({ type: 'system', id, content: id });
const tool = (id: string, call: string) => ({
  type: 'tool',
  id,
  tool_call_id: call,
  content: 'found',
});
const values = (...messages: unknown[]): StreamEvent => ({
  type: 'values',
  data: { messages },
});
/** What a server streams first: the thread as it was before the run's input. */
const input = (...messages: unknown[]): StreamEvent => ({
  type: 'checkpoints',
  data: { values: { messages }, metadata: { source: 'input', step: 3 } },
});
const chunk = (id: string, content: string): StreamEvent => ({
  type: 'messages',
  messageMetadata: { langgraph_node: 'model' },
  messages: [{ type: 'AIMessageChunk', id, content }],
});
const ids = (messages: readonly { readonly id: string }[]) =>
  messages.map(({ id }) => id);

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

/** A session that sends a question, and the id it gave the question. */
async function ask(
  loaded: unknown[] = []
): Promise<ReturnType<typeof controlledSession> & Asked> {
  const f = controlledSession();
  cleanups.push(() => f.session.dispose());
  if (loaded.length) {
    f.getHistory.mockResolvedValue([saved('loaded', loaded)]);
    await f.session.load?.();
  }
  const run = f.session.submit('Now?');
  await f.started();
  const transcript = () => f.session.getSnapshot().messages;
  return { ...f, run, transcript, question: transcript().at(-1)!.id };
}
interface Asked {
  readonly run: Promise<unknown>;
  readonly question: string;
  readonly transcript: () => readonly Message[];
}

describe('a run on a thread whose history is not on screen', () => {
  const stored = [
    system('rules'),
    ai('greeting', 'Hi', ['c0']),
    tool('t0', 'c0'),
    human('u1'),
    ai('a1'),
    human('u2'),
    ai('a2'),
  ];
  const order = ids(stored);

  it('shows the stored messages above the question, in their order', async () => {
    const f = await ask();
    await f.emit(values(...stored, human(f.question, 'Now?')));
    expect(ids(f.transcript())).toEqual([...order, f.question]);
    await f.emit(chunk('new', 'Yes'));
    await f.emit(
      values(...stored, human(f.question, 'Now?'), ai('new', 'Yes'))
    );
    expect(ids(f.transcript())).toEqual([...order, f.question, 'new']);
    f.streams[0].finish();
    expect(await f.run).toBe('success');
    expect(ids(f.transcript())).toEqual([...order, f.question, 'new']);
    // And the next question goes to the end.
    void f.session.submit('And then?');
    expect(ids(f.transcript()).slice(0, -1)).toEqual([
      ...order,
      f.question,
      'new',
    ]);
  });

  it('shows them there when the first state is from before the question', async () => {
    const f = await ask();
    await f.emit(input(...stored));
    expect(ids(f.transcript())).toEqual([...order, f.question]);
    await f.emit(values(...stored, human(f.question, 'Now?')));
    await f.emit(
      values(...stored, human(f.question, 'Now?'), ai('new', 'Yes'))
    );
    expect(ids(f.transcript())).toEqual([...order, f.question, 'new']);
  });

  it('keeps the reply below the question when it was streamed first', async () => {
    const f = await ask();
    await f.emit(chunk('new', 'Ye'));
    await f.emit(
      values(...stored, human(f.question, 'Now?'), ai('new', 'Yes'))
    );
    expect(ids(f.transcript())).toEqual([...order, f.question, 'new']);
  });

  it('puts what the loaded history missed where the thread has it', async () => {
    // The answer to the first question was saved after the history was read.
    const f = await ask([human('u1')]);
    await f.emit(values(human('u1'), ai('a1'), human(f.question, 'Now?')));
    expect(ids(f.transcript())).toEqual(['u1', 'a1', f.question]);
  });

  it('does not show a stored answer as being written, nor as part of what failed', async () => {
    const f = await ask();
    await f.emit(values(...stored, human(f.question, 'Now?')));
    const answers = () =>
      f
        .transcript()
        .flatMap(({ role, delivery }) =>
          role === 'assistant' ? [delivery] : []
        );
    const finished = { phase: 'complete', outcome: 'success' };
    expect(answers()).toMatchObject([finished, finished, finished]);
    await f.emit({ type: 'error', data: { message: 'No' } });
    expect(await f.run).toBe('error');
    expect(answers()).toMatchObject([finished, finished, finished]);
  });

  it('keeps each message on screen as it is', async () => {
    const f = await ask(stored);
    const before = f.transcript();
    await f.emit(values(...stored, human(f.question, 'Now?')));
    f.transcript().forEach((message, index) => {
      if (message.id !== f.question) expect(message).toBe(before[index]);
    });
    expect(ids(f.transcript())).toEqual(ids(before));
  });

  it('continues the last turn, not a stored one, after a stop', async () => {
    const f = await ask();
    await f.emit(values(...stored, human(f.question, 'Now?')));
    await f.session.stop();
    expect(
      f
        .transcript()
        .filter(({ role }) => role === 'user')
        .at(-1)?.id
    ).toBe(f.question);
  });
});

describe('where a run puts messages from before its question', () => {
  const row = (id: string, role: Message['role'] = 'assistant'): Message => ({
    id,
    role,
    content: id,
    delivery: completeDelivery(id, 'success'),
  });
  const screen = (...messages: Message[]) =>
    messages.reduce(
      (state, message) =>
        reduceMessages(state, { type: 'message', mode: 'snapshot', message }),
      initialMessageState()
    );
  const run = (baseline: string[]) =>
    ({
      generation: 'run',
      userId: 'q',
      baselineIds: new Set(baseline),
      sawAssistant: false,
      terminal: false,
      paused: false,
      canonical: [],
    } satisfies StreamProjection);
  const shown = (
    rows: Message[],
    wire: unknown[],
    event: (...messages: unknown[]) => StreamEvent = values
  ) => {
    const before = screen(...rows);
    const { state, projection } = projectStream(
      before,
      run(ids(rows).filter((id) => id !== 'q')),
      event(...wire)
    );
    expect(ids(finalizeProjection(state, projection).messages)).toEqual(
      ids(state.messages)
    );
    return ids(state.messages);
  };
  const history = [row('u1', 'user'), row('a1')];
  const question = row('q', 'user');

  it('puts each above the next message that was already there', () => {
    expect(
      shown(
        [...history, question],
        [
          system('summary'),
          human('u1'),
          ai('a1'),
          tool('t1', 'c1'),
          human('u2'),
          ai('a2'),
          human('q'),
          ai('new'),
        ]
      )
    ).toEqual(['summary', 'u1', 'a1', 't1', 'u2', 'a2', 'q', 'new']);
  });

  it('never moves what is on screen, whatever order the thread has', () => {
    expect(
      shown(
        [...history, question],
        [ai('a1'), system('s'), human('u1'), human('q')]
      )
    ).toEqual(['s', 'u1', 'a1', 'q']);
  });

  it('keeps removed messages and puts their replacements above the question', () => {
    // A graph that removed every message and added them again under new ids.
    expect(
      shown([...history, question], [human('u1b'), ai('a1b'), human('q')])
    ).toEqual(['u1', 'a1', 'u1b', 'a1b', 'q']);
  });

  it('puts a state from before the question above it', () => {
    expect(
      shown(
        [...history, question],
        [system('s'), human('u1'), ai('a1'), human('u2'), ai('a2')],
        input
      )
    ).toEqual(['s', 'u1', 'a1', 'u2', 'a2', 'q']);
    expect(shown([question], [ai('s0')], input)).toEqual(['s0', 'q']);
  });

  it('takes no tool call of a stored message for one of this run', () => {
    for (const event of [
      input(ai('s0', '', ['old'])),
      values(ai('s0', '', ['old']), human('q')),
    ])
      expect(
        projectStream(screen(question), run([]), event).projection.toolCallIds
      ).toBeUndefined();
  });

  it('adds to the end when the thread has another id for the question, or none', () => {
    expect(shown([question], [ai('s0'), human('server'), ai('new')])).toEqual([
      'q',
      's0',
      'server',
      'new',
    ]);
    expect(shown([question], [ai('s0'), ai('new')])).toEqual([
      'q',
      's0',
      'new',
    ]);
    expect(shown([], [ai('s0'), human('q'), ai('new')])).toEqual([
      's0',
      'q',
      'new',
    ]);
  });

  it('leaves the reply below the question when no message has an id', () => {
    // All of them share one row then, which ends up holding the reply.
    const nameless = (content: string) => ({ type: 'ai', content });
    expect(
      shown([question], [nameless('old'), human('q'), nameless('new')])
    ).toEqual(['q', 'run-assistant']);
  });

  it('places a repeated id once', () => {
    expect(
      shown([question], [ai('s0'), ai('s1'), ai('s0'), human('q')])
    ).toEqual(['s0', 's1', 'q']);
  });

  it('reads a long thread once', () => {
    const wire = Array.from({ length: 4000 }, (_, i) =>
      i % 2 ? ai(`m${i}`) : human(`m${i}`)
    );
    let writes = 0;
    const set = Map.prototype.set;
    // Every index of the transcript is a map write for each of its messages.
    Map.prototype.set = function (key, value) {
      writes++;
      return set.call(this, key, value);
    };
    try {
      expect(shown([question], [...wire, human('q')])).toHaveLength(4001);
    } finally {
      Map.prototype.set = set;
    }
    expect(writes).toBeLessThan(20 * wire.length);
  });
});
