import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Message } from '@threadplane/core';
import { createMarkdown } from '@threadplane/content/markdown';
import {
  answerUiLimits,
  type AnswerUiPart as ContentPart,
} from '@threadplane/content/messages';
import { createMessageParts } from '@threadplane/content/message-parts';
import {
  compileAnswerUi,
  compileMessage,
  createCompiler,
  createMessageCompiler,
} from './compiler-api';
import { createBlockLines } from './block-lines';
import {
  createB4MessageFeed,
  createPartFeed,
  fromAgentMessage,
  type AnswerUiPart,
} from './messages';
import { ownPart } from './part-feed';
import { recordedBlocks, recordedTurns } from './testing/recorded-turns';
import { readLive, type LiveEvent } from './live';
import type { Program, StreamEvent } from './api';
import { maxSourceSize } from './protocol';

// Record what reaches each region compiler. Everything else is the real module.
const seen = vi.hoisted(() => ({
  compilers: 0,
  pushes: [] as string[][],
  finished: [] as boolean[],
}));
vi.mock('./page-compiler', async (original) => {
  const real = await original<typeof import('./page-compiler')>();
  return {
    ...real,
    createCompiler(publish: (program: Program, end: number) => void) {
      const index = seen.compilers++;
      const pushes: string[] = (seen.pushes[index] = []);
      seen.finished[index] = false;
      const compiler = real.createCompiler(publish);
      return {
        push(chunk: string) {
          pushes.push(chunk);
          compiler.push(chunk);
        },
        finish() {
          compiler.finish();
          seen.finished[index] = true;
        },
      };
    },
  };
});
const request = vi.fn(() => {
  throw Error('A feed never makes a request');
});
beforeEach(() => {
  seen.compilers = 0;
  seen.pushes.length = 0;
  seen.finished.length = 0;
  request.mockClear();
  vi.stubGlobal('fetch', request);
});
afterEach(() => vi.unstubAllGlobals());

const lines = [
  'function Answer() {',
  '  const [n, setN] = useState(2)',
  '  return (',
  '    <stack>',
  '      <input label="Count" type="range" min={0} max={10} value={n} onChange={setN} />',
  '      <text>{n * 3 + " pieces"}</text>',
  '      <text size="small">Each one counts three times.</text>',
  '    </stack>',
  '  )',
  '}',
];
const source = lines.join('\n');
const region = (text: string) => ':::jsx\n' + text + '\n:::\n';
const expected = compileAnswerUi(region(source));

function part(
  text: string,
  phase: AnswerUiPart['phase'],
  epoch = 0,
  index = 0
): AnswerUiPart {
  return {
    type: 'answer-ui',
    key: index + ':' + epoch,
    index,
    position: 1,
    epoch,
    source: text,
    phase,
    ...(phase === 'incomplete' && { reason: 'unclosed' as const }),
  };
}
function open(feed: ReturnType<typeof createPartFeed>, signal?: AbortSignal) {
  const events: StreamEvent[] = [];
  const result = { events, state: 'pending' as 'pending' | 'done' | 'failed' };
  const controller = new AbortController();
  const promise = feed.source
    .open((event) => events.push(event), signal ?? controller.signal)
    .then(
      () => {
        result.state = 'done';
      },
      () => {
        result.state = 'failed';
      }
    );
  return Object.assign(result, {
    promise,
    programs: () =>
      events.flatMap((event) =>
        event.type === 'program' ? [event.program] : []
      ),
  });
}
const settled = () => new Promise((done) => setTimeout(done));

test('the local part shape is the one content publishes', () => {
  const ours: AnswerUiPart = part('', 'streaming');
  const theirs: ContentPart = ours;
  const back: AnswerUiPart = theirs;
  expect(back).toBe(ours);
});

test('the compiler sees each line once, in whole lines, as the block grows', async () => {
  const feed = createPartFeed();
  const reader = open(feed);
  // Token-sized snapshots, most of them ending in the middle of a line.
  for (let end = 1; end < source.length; end += 7) {
    feed.update(part(source.slice(0, end), 'streaming'));
    await settled();
  }
  feed.update(part(source.slice(0, -1), 'streaming'));
  await settled();
  expect(seen.compilers).toBe(1);
  const streamed = seen.pushes[0].slice();
  expect(streamed[0]).toBe(':::jsx\n');
  for (const chunk of streamed) expect(chunk.endsWith('\n')).toBe(true);
  expect(streamed.join('')).toBe(
    ':::jsx\n' + source.slice(0, source.lastIndexOf('\n') + 1)
  );
  expect(reader.programs().length).toBeGreaterThan(0);
  expect(reader.state).toBe('pending');

  feed.update(part(source, 'complete'));
  await reader.promise;
  expect(reader.state).toBe('done');
  expect(seen.compilers).toBe(1);
  expect(seen.pushes[0].join('')).toBe(region(source));
  expect(reader.programs()).toEqual(expected);
  expect(reader.events.at(-1)).toEqual({
    type: 'done',
    revision: expected.length,
  });
  expect(request).not.toHaveBeenCalled();
  feed.dispose();
});

test('waits while the source is shorter than what was pushed', async () => {
  const feed = createPartFeed();
  const reader = open(feed);
  const head = lines.slice(0, 6).join('\n') + '\n';
  feed.update(part(head, 'streaming'));
  await settled();
  const pushed = seen.pushes[0].join('');
  const programs = reader.programs().length;
  expect(pushed).toBe(':::jsx\n' + head);

  // The parser withholds a line that may turn out to close the fence.
  feed.update(part(head.slice(0, -1), 'streaming'));
  feed.update(part(lines.slice(0, 5).join('\n'), 'streaming'));
  await settled();
  expect(seen.pushes[0].join('')).toBe(pushed);
  expect(reader.programs()).toHaveLength(programs);
  expect(reader.state).toBe('pending');

  feed.update(part(source, 'complete'));
  await reader.promise;
  expect(reader.state).toBe('done');
  expect(seen.pushes[0].join('')).toBe(region(source));
  expect(reader.programs()).toEqual(expected);
  feed.dispose();
});

test('a block that ends one line feed short of what was pushed still closes', async () => {
  const feed = createPartFeed();
  const reader = open(feed);
  feed.update(part(source + '\n', 'streaming'));
  await settled();
  feed.update(part(source, 'complete'));
  await reader.promise;
  expect(reader.state).toBe('done');
  expect(seen.pushes[0].join('')).toBe(region(source));
  expect(reader.programs()).toEqual(expected);
  feed.dispose();
});

test('finishes the region when closed and emits done only when complete', async () => {
  const feed = createPartFeed();
  const reader = open(feed);
  feed.update(part(source, 'closed'));
  await settled();
  expect(seen.finished[0]).toBe(true);
  expect(reader.programs()).toEqual(expected);
  expect(reader.events.some((event) => event.type === 'done')).toBe(false);
  expect(reader.state).toBe('pending');

  // Identical text replayed from a prefix keeps the epoch and changes nothing.
  feed.update(part(source.slice(0, 40), 'streaming'));
  await settled();
  expect(reader.state).toBe('pending');

  feed.update(part(source, 'complete'));
  await reader.promise;
  expect(reader.state).toBe('done');
  expect(seen.compilers).toBe(1);
  expect(reader.programs()).toEqual(expected);
  expect(reader.events.at(-1)).toEqual({
    type: 'done',
    revision: expected.length,
  });
  feed.dispose();
});

test('fails when the block is incomplete, before or after it streamed', async () => {
  const early = createPartFeed();
  early.update(part(source, 'incomplete'));
  const first = open(early);
  await first.promise;
  expect(first.state).toBe('failed');
  expect(first.events).toEqual([]);
  expect(seen.compilers).toBe(0);

  const late = createPartFeed();
  const second = open(late);
  late.update(part(lines.slice(0, 6).join('\n') + '\n', 'streaming'));
  await settled();
  expect(second.programs().length).toBeGreaterThan(0);
  late.update(part(lines.slice(0, 6).join('\n') + '\n', 'incomplete'));
  await second.promise;
  expect(second.state).toBe('failed');
  expect(second.events.some((event) => event.type === 'done')).toBe(false);
  early.dispose();
  late.dispose();
});

test('rejects a part from another epoch or another block', () => {
  const feed = createPartFeed();
  feed.update(part(lines[0] + '\n', 'streaming'));
  expect(() => feed.update(part(source, 'streaming', 1))).toThrow(/epoch/);
  expect(() => feed.update(part(source, 'streaming', 0, 1))).toThrow(/epoch/);
  // The feed still follows its own block.
  feed.update(part(source, 'complete'));
  feed.dispose();
});

test('opening again after a failure compiles from scratch without a request', async () => {
  const feed = createPartFeed();
  feed.update(part(source, 'complete'));
  const controller = new AbortController();
  const reason = Error('The guest refused this revision');
  const failing = feed.source.open((event) => {
    if (event.type === 'program' && event.program.revision === 2) throw reason;
  }, controller.signal);
  await expect(failing).rejects.toBe(reason);
  // The mark of a program that does not compile. This one does.
  expect('refused' in reason).toBe(false);
  expect(seen.compilers).toBe(1);

  const retry = open(feed);
  await retry.promise;
  expect(retry.state).toBe('done');
  expect(seen.compilers).toBe(2);
  expect(seen.pushes[1].join('')).toBe(region(source));
  expect(retry.programs()).toEqual(expected);
  expect(retry.programs()[0].revision).toBe(1);

  // Two mounts of one block, as under React Strict Mode, each get every program.
  const aborted = new AbortController();
  const dropped = open(feed, aborted.signal);
  aborted.abort();
  const kept = open(feed);
  await Promise.all([dropped.promise, kept.promise]);
  expect(dropped.state).toBe('failed');
  expect(kept.programs()).toEqual(expected);
  expect(request).not.toHaveBeenCalled();
  feed.dispose();
});

test('a broken block does not affect the feed of its neighbor', async () => {
  const good = createPartFeed();
  const bad = createPartFeed();
  const first = open(good);
  const second = open(bad);
  const broken = source.replace('useState(2)', 'globalThis.name');
  for (let end = 20; end < source.length; end += 20) {
    good.update(part(source.slice(0, end), 'streaming', 0, 0));
    bad.update(part(broken.slice(0, end), 'streaming', 0, 1));
    await settled();
  }
  good.update(part(source, 'complete', 0, 0));
  bad.update(part(broken, 'complete', 0, 1));
  await Promise.all([first.promise, second.promise]);
  expect(second.state).toBe('failed');
  expect(second.events.some((event) => event.type === 'done')).toBe(false);
  expect(first.state).toBe('done');
  expect(first.programs()).toEqual(expected);
  good.dispose();
  bad.dispose();
});

test('dispose ends every open reader and later updates are ignored', async () => {
  const feed = createPartFeed();
  const reader = open(feed);
  feed.update(part(lines.slice(0, 6).join('\n') + '\n', 'streaming'));
  await settled();
  const pushed = seen.pushes[0].length;
  feed.dispose();
  await reader.promise;
  expect(reader.state).toBe('failed');
  feed.update(part(source, 'complete'));
  await settled();
  expect(seen.pushes[0]).toHaveLength(pushed);
  await expect(
    feed.source.open(() => undefined, new AbortController().signal)
  ).rejects.toThrow(/disposed/);
});

type Turn = {
  name: string;
  role: Message['role'];
  content: string;
  toolCallIds?: string[];
};
const turns: Turn[] = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, '../../../fixtures/generative-ui/turns.json'),
    'utf8'
  )
).turns;
const turn = (name: string) => {
  const found = turns.find((candidate) => candidate.name === name);
  if (!found) throw Error('Missing recorded turn ' + name);
  return found;
};

test('recorded two-calculator turn: one feed per block matches server validation at every token boundary', async () => {
  const { content } = turn('authorized two calculators');
  const markdown = createMarkdown({
    generation: 'run',
    phase: 'streaming',
    content: '',
  });
  const parts = createMessageParts();
  const feeds = new Map<
    string,
    { feed: ReturnType<typeof createPartFeed>; reader: ReturnType<typeof open> }
  >();
  const message = (text: string, done: boolean): Message => ({
    id: 'a1',
    role: 'assistant',
    content: text,
    delivery: done
      ? { phase: 'complete', generation: 'run', outcome: 'success' }
      : { phase: 'streaming', generation: 'run' },
  });
  for (let end = 1; end <= content.length + 1; end++) {
    const done = end > content.length;
    const text = content.slice(0, end);
    markdown.update({
      generation: 'run',
      phase: done ? 'complete' : 'streaming',
      content: text,
    });
    for (const next of parts.update(
      markdown.getSnapshot(),
      message(text, done),
      true
    )) {
      if (next.type !== 'answer-ui') continue;
      let owner = feeds.get(next.key);
      if (!owner) {
        const feed = createPartFeed();
        owner = { feed, reader: open(feed) };
        feeds.set(next.key, owner);
      }
      owner.feed.update(next);
    }
    if (end % 16 === 0) await settled();
  }
  markdown.dispose();
  expect([...feeds.keys()]).toEqual(['0:0', '1:0']);
  await Promise.all([...feeds.values()].map(({ reader }) => reader.promise));
  const regions = compileMessage(content);
  expect(regions).toHaveLength(2);
  [...feeds.values()].forEach(({ reader, feed }, index) => {
    expect(reader.state).toBe('done');
    expect(reader.programs()).toEqual(regions[index]);
    feed.dispose();
  });
  // One compiler per block, plus none for the Markdown around them.
  expect(seen.compilers).toBe(2);
  expect(request).not.toHaveBeenCalled();
});

function session(initial: Message) {
  let messages: readonly Message[] = [initial];
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => ({ messages }),
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    replace(next: Message) {
      messages = [next];
      for (const notify of [...listeners]) notify();
    },
    listeners,
  };
}
async function read(response: Response | Promise<Response>) {
  const events: LiveEvent[] = [];
  const { body } = await response;
  if (!body) throw Error('Expected a body');
  await readLive(body, (event) => events.push(event));
  return events;
}

test('fromAgentMessage accepts an assistant message that also carries tool calls', async () => {
  const { content, toolCallIds } = turn(
    'authorized tool-bearing assistant message'
  );
  expect(toolCallIds).toEqual(['call_1']);
  const feed = session({
    id: 'a1',
    role: 'assistant',
    content,
    toolCallIds,
    blocks: [
      { type: 'text', text: content },
      { type: 'tool-call', id: 'call_1', name: 'lookup', args: {} },
    ] as Message['blocks'],
    delivery: { phase: 'complete', generation: 'a1', outcome: 'success' },
  });
  const events = await read(
    fromAgentMessage(feed, { id: 'a1', generation: 'a1', index: 0 })(
      new AbortController().signal
    )
  );
  const [programs] = compileMessage(content);
  expect(events).toEqual([
    ...programs.map((program) => ({ type: 'program', program })),
    { type: 'done', revision: programs.length },
  ]);
  expect(feed.listeners.size).toBe(0);
});

// The parser shows the spaces of an unfinished line and takes them back when
// a backtick arrives, because the line may then close the fence.
test.each([
  ['an indented closing fence', '', '  ```'],
  ['a line of indented backticks', '  // Use\n  ``\n', '```'],
  ['a comment that looks like a fence', '  /*\n  ```js\n  */\n', '```'],
])(
  'a message compiles at every token boundary with %s',
  async (_, extra, close) => {
    const block =
      '```answer-ui-v1\nfunction Answer() {\n' +
      extra +
      '  return (<stack><text>Hi</text></stack>)\n}\n' +
      close;
    const content = `Before.\n\n${block}\n\nBetween.\n\n${block}\n\nAfter.`;
    const expected = compileMessage(content);
    expect(expected.map((programs) => programs.length)).toEqual([1, 1]);

    const whole = createMessageCompiler();
    for (const token of content) whole.push(token);
    expect(whole.finish()).toEqual(expected);
    for (let at = 1; at < content.length; at++) {
      const split = createMessageCompiler();
      split.push(content.slice(0, at));
      split.push(content.slice(at));
      expect(split.finish()).toEqual(expected);
    }

    const message = (text: string, done = false): Message => ({
      id: 'a1',
      role: 'assistant',
      content: text,
      delivery: done
        ? { phase: 'complete', generation: 'run', outcome: 'success' }
        : { phase: 'streaming', generation: 'run' },
    });
    const chat = session(message(''));
    const answer = fromAgentMessage(chat, { id: 'a1', index: 1 });
    const events = read(answer(new AbortController().signal));
    await settled();
    for (let end = 1; end <= content.length; end++)
      chat.replace(message(content.slice(0, end)));
    chat.replace(message(content, true));
    expect((await events).at(-1)).toEqual({ type: 'done', revision: 1 });
  }
);

test('a message compiler still refuses a block whose source is replaced', () => {
  const lines = createBlockLines(createCompiler(() => undefined));
  lines.update('function Answer() {\n  ', false);
  lines.update('function Answer() {', false);
  expect(() => lines.update('function Other() {\n', false)).toThrow(
    'Interactive source changed'
  );
});

test('fromAgentMessage follows identical text across a generation change', async () => {
  const { content } = turn('authorized mixed answer');
  const cut = content.indexOf('return');
  const feed = session({
    id: 'a1',
    role: 'assistant',
    content: content.slice(0, cut),
    delivery: { phase: 'streaming', generation: 'run-7f3' },
  });
  const pending = read(
    fromAgentMessage(feed, { id: 'a1', generation: 'run-7f3', index: 0 })(
      new AbortController().signal
    )
  );
  await vi.waitFor(() => expect(feed.listeners.size).toBe(1));
  // A reload restores the same text under the message ID, first from a prefix.
  feed.replace({
    id: 'a1',
    role: 'assistant',
    content: content.slice(0, cut - 10),
    delivery: { phase: 'streaming', generation: 'a1' },
  });
  feed.replace({
    id: 'a1',
    role: 'assistant',
    content,
    delivery: { phase: 'complete', generation: 'a1', outcome: 'paused' },
  });
  const events = await pending;
  const [programs] = compileMessage(content);
  expect(events.at(-1)).toEqual({ type: 'done', revision: programs.length });
  expect(events.slice(0, -1)).toEqual(
    programs.map((program) => ({ type: 'program', program }))
  );
});

test('fromAgentMessage finishes a whole block of a reply that was stopped, failed or cut off', async () => {
  const { content } = turn('authorized answer stopped in its fourth block');
  const source = (
    index: number,
    outcome: 'aborted' | 'error' | 'interrupted'
  ) =>
    fromAgentMessage(
      session({
        id: 'a1',
        role: 'assistant',
        content,
        delivery: { phase: 'complete', generation: 'a1', outcome },
      }),
      { id: 'a1', index }
    )(new AbortController().signal);
  for (const outcome of ['aborted', 'error', 'interrupted'] as const) {
    const events = await read(source(2, outcome));
    expect(events.map((event) => event.type)).toEqual(['program', 'done']);
    // The block it was cut off in never closed.
    await expect(read(source(3, outcome))).rejects.toThrow('Unclosed');
  }
});

test('fromAgentMessage still refuses other roles and replaced text', async () => {
  const { content } = turn('authorized mixed answer');
  const signal = () => new AbortController().signal;
  const location = { id: 'a1', index: 0 };
  const delivery = {
    phase: 'complete',
    generation: 'a1',
    outcome: 'success',
  } as const;
  await expect(
    read(
      fromAgentMessage(
        session({ id: 'a1', role: 'tool', content, delivery }),
        location
      )(signal())
    )
  ).rejects.toThrow();
  const replaced = session({
    id: 'a1',
    role: 'assistant',
    content: content.slice(0, 60),
    delivery: { phase: 'streaming', generation: 'a1' },
  });
  const pending = read(fromAgentMessage(replaced, location)(signal()));
  await vi.waitFor(() => expect(replaced.listeners.size).toBe(1));
  replaced.replace({
    id: 'a1',
    role: 'assistant',
    content: 'Something else entirely.',
    delivery,
  });
  await expect(pending).rejects.toThrow();
  expect(() =>
    fromAgentMessage(replaced, { id: 'a1', index: answerUiLimits().blocks })
  ).toThrow(/index/);
});

test('server validation stays strict and reads its limits from the shared contract', () => {
  const { blocks, messageUnits, language } = answerUiLimits();
  expect(maxSourceSize).toBe(messageUnits);
  const block =
    '```' +
    language +
    '\nfunction Answer() {\n  return (<stack><text>Hi</text></stack>)\n}\n```\n\n';
  expect(compileMessage(block.repeat(blocks))).toHaveLength(blocks);
  expect(() => compileMessage(block.repeat(blocks + 1))).toThrow(/Too many/);
  expect(() => compileMessage('x'.repeat(messageUnits + 1))).toThrow(
    /too large/
  );
  expect(() => compileMessage(block.slice(0, -6))).toThrow(/Unclosed/);
  expect(() => compileAnswerUi('x'.repeat(messageUnits + 1))).toThrow(
    /too large/
  );
});

test('a block over the limit waits under its key and recovers without a retry', async () => {
  const limit = (text: string): AnswerUiPart => ({
    ...part(text, 'incomplete'),
    reason: 'limit',
  });
  // Over the limit before anything streamed: no compiler, and not a failure.
  const early = createPartFeed();
  early.update(limit(lines[0] + '\n'));
  const first = open(early);
  await settled();
  expect(first.state).toBe('pending');
  expect(seen.compilers).toBe(0);
  early.update(part(source, 'complete'));
  await first.promise;
  expect(first.state).toBe('done');
  expect(first.programs()).toEqual(expected);

  // Over the limit after it streamed, then valid again under the same key.
  const late = createPartFeed();
  const second = open(late);
  const head = lines.slice(0, 6).join('\n') + '\n';
  late.update(part(head, 'streaming'));
  await settled();
  const before = second.programs().length;
  expect(before).toBeGreaterThan(0);
  late.update(limit(head));
  await settled();
  expect(second.state).toBe('pending');
  late.update(part(source, 'streaming'));
  late.update(part(source, 'complete'));
  await second.promise;
  expect(second.state).toBe('done');
  expect(second.programs()).toEqual(expected);
  // The lines pushed before the limit were not pushed again.
  expect(seen.pushes[1].join('')).toBe(region(source));
  expect(seen.compilers).toBe(2);

  // Disposing ends a reader that is still waiting.
  const waiting = createPartFeed();
  waiting.update(limit(head));
  const third = open(waiting);
  await settled();
  waiting.dispose();
  await third.promise;
  expect(third.state).toBe('failed');
  early.dispose();
  late.dispose();
});

test('an owner keeps a block that grows and replaces one that is another block', () => {
  const a = part(source, 'complete');
  const start = ownPart(undefined, a, 'm1');
  expect(start.generation).toBe(0);
  expect(ownPart(start, a, 'm1')).toBe(start);
  // The same key in another message is another block, even with equal text.
  expect(ownPart(start, { ...a }, 'm2').generation).toBe(1);
  // The same key and row with different text is another block.
  const other = part(source.replace('Count', 'Total'), 'complete');
  expect(ownPart(start, other, 'm1').generation).toBe(1);
  expect(ownPart(start, other).generation).toBe(1);
  // A finished block that grows is another block. Replayed from a prefix it is not.
  expect(
    ownPart(start, part(source + '\n// more', 'complete'), 'm1').generation
  ).toBe(1);
  const replay = ownPart(start, part(source.slice(0, 40), 'streaming'), 'm1');
  expect(replay.generation).toBe(0);
  expect(ownPart(replay, a, 'm1').generation).toBe(0);
  expect(
    ownPart(replay, part(source.slice(0, 40) + 'x', 'streaming'), 'm1')
      .generation
  ).toBe(1);

  // Token streaming, a withheld line and the closing snapshot are one block.
  let held = ownPart(undefined, part(lines[0] + '\n', 'streaming'));
  for (const next of [
    part(lines.slice(0, 3).join('\n') + '\n', 'streaming'),
    part(lines.slice(0, 3).join('\n'), 'streaming'),
    part(source + '\n', 'streaming'),
    part(source, 'closed'),
    part(source, 'complete'),
    part(source, 'incomplete'),
  ])
    held = ownPart(held, next);
  expect(held.generation).toBe(0);
  // A block that closes with less than the whole lines it streamed is
  // another block: its feed has already pushed the lines that are gone.
  const streamed = ownPart(
    undefined,
    part('AAA\nBBB\nCCC\nDDD\n', 'streaming')
  );
  expect(ownPart(streamed, part('AAA', 'closed')).generation).toBe(1);
  expect(
    ownPart(streamed, part('AAA\nBBB\nCCC\nDDD', 'closed')).generation
  ).toBe(0);
  // A withheld last line is not a whole line.
  const withheld = ownPart(undefined, part('AAA\n  `', 'streaming'));
  expect(ownPart(withheld, part('AAA', 'closed')).generation).toBe(0);
  // A failed block that changes, and a new key, are new blocks.
  expect(ownPart(held, part(source + '\n', 'streaming')).generation).toBe(1);
  expect(ownPart(start, part(source, 'complete', 1), 'm1').generation).toBe(1);
});

test.each(recordedTurns)(
  'recorded turn "$name": every block reaches a feed with the recorded outcome',
  async (recorded) => {
    const { blocks } = recordedBlocks(recorded);
    // What the recording says the reader gets, block by block.
    expect(blocks.map((block) => block.phase)).toEqual(
      recorded.expect.phases ?? []
    );
    expect(blocks.flatMap((block) => block.reason ?? [])).toEqual(
      recorded.expect.reasons ?? []
    );
    // The strict check takes the message without the block it was cut off in.
    const whole = recorded.expect.reasons
      ? recorded.content.slice(0, recorded.content.lastIndexOf('```'))
      : recorded.content;
    const regions = blocks.length ? compileMessage(whole) : [];
    for (const [index, block] of blocks.entries()) {
      const feed = createPartFeed();
      feed.update(block);
      const reader = open(feed);
      await reader.promise;
      if (block.phase === 'complete') {
        expect(reader.state).toBe('done');
        expect(reader.programs()).toEqual(regions[index]);
      } else {
        // Nothing of an unfinished block is compiled or shown.
        expect(reader.state).toBe('failed');
        expect(reader.events).toEqual([]);
      }
      feed.dispose();
    }
    // Inert content never starts a compiler: other roles, unauthorized
    // history, quoted and list-nested fences, and both whole-message formats.
    expect(seen.compilers).toBe(
      blocks.filter((block) => block.phase === 'complete').length
    );
    expect(request).not.toHaveBeenCalled();
  }
);

test('a native run that fails says why, in the error it throws and in its snapshot', async () => {
  const run = async (output: unknown) => {
    const feed = createB4MessageFeed({ id: 'a', generation: 'b' });
    async function* frames() {
      yield { event: 'chunk', data: 'Hi' };
      yield { event: 'done', data: { output } };
    }
    const thrown = await feed.consume(frames()).catch((error) => error.message);
    return [thrown, feed.getSnapshot()] as const;
  };
  for (const [output, message] of [
    [{ error: 'provider overloaded' }, 'provider overloaded'],
    [{ error: 'provider overloaded', messages: [] }, 'provider overloaded'],
    [{ error: { code: 1 } }, 'Expected one B4 assistant response'],
  ] as const) {
    const [thrown, snapshot] = await run(output);
    expect(thrown).toBe(message);
    expect(snapshot).toMatchObject({
      status: 'error',
      error: { kind: 'server', message, retryable: false },
    });
  }
  const [thrown, snapshot] = await run({ messages: [] });
  expect([thrown, snapshot.status]).toEqual([undefined, 'idle']);
  expect(snapshot).not.toHaveProperty('error');
});
