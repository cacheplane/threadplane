import {
  completeDelivery,
  streamingDelivery,
  ɵregisterMessageReader,
  type Message,
} from '@threadplane/core';
import { describe, expect, test } from 'vitest';
import { createNewReplies } from './index.js';

const BLOCK = '```answer-ui-v1\nexport default () => <text value="hi" />\n```';
const message = (
  id: string,
  role: Message['role'],
  streaming = false,
  more: Partial<Message> = {}
): Message => ({
  id,
  role,
  content: role === 'assistant' ? BLOCK : 'Hello',
  delivery: streaming ? streamingDelivery(id) : completeDelivery(id, 'success'),
  ...more,
});
const user = (id: string) => message(id, 'user');
const done = (id: string, more?: Partial<Message>) =>
  message(id, 'assistant', false, more);
const writing = (id: string) => message(id, 'assistant', true);

const IDLE = false;
const RUNNING = true;
/** Shows the snapshots in order and returns the ids of new replies in the last. */
function after(...snapshots: [readonly Message[], boolean][]): string[] {
  const replies = createNewReplies();
  for (const [messages, running] of snapshots) replies.see(messages, running);
  return newOnes(replies, snapshots[snapshots.length - 1][0]);
}
const newOnes = (
  replies: ReturnType<typeof createNewReplies>,
  messages: readonly Message[]
) => messages.map(({ id }) => id).filter((id) => replies.has(id));

describe('a message this page saw arrive', () => {
  test('tracks a certified append without reclassifying stored history', () => {
    const replies = createNewReplies();
    const base = [user('old'), done('stored'), user('question')];
    replies.see(base, RUNNING);
    const key = { base };
    for (const tail of [writing('reply'), done('reply')]) {
      const rows = {
        length: 4,
        at(index: number) {
          if (index === -1 || index === 3) return tail;
          throw new Error('Unexpected history read');
        },
      };
      ɵregisterMessageReader({}, rows, key);
      replies.see(rows, tail.delivery.phase === 'streaming');
      expect(replies.has('reply')).toBe(true);
      expect(replies.has('stored')).toBe(false);
    }
  });

  test('is new when it streams in, and stays new once it is finished', () => {
    const replies = createNewReplies();
    replies.see([user('u1')], RUNNING);
    expect(replies.has('a1')).toBe(false);
    replies.see([user('u1'), writing('a1')], RUNNING);
    expect(replies.has('a1')).toBe(true);
    replies.see([user('u1'), done('a1')], IDLE);
    expect(replies.has('a1')).toBe(true);
  });

  test('is new when the page only ever sees it together with its question', () => {
    expect(after([[], IDLE], [[user('u1'), writing('a1')], RUNNING])).toEqual([
      'a1',
    ]);
  });

  test('is new when the page joins a run that is writing it', () => {
    // First snapshot of the page, and one after a restored history.
    expect(after([[user('u1'), writing('a1')], RUNNING])).toEqual(['a1']);
    const history = [user('u1'), done('a1'), user('u2')];
    expect(
      after([history, IDLE], [[...history, writing('a2')], RUNNING])
    ).toEqual(['a2']);
  });

  test('is new when the agent speaks first', () => {
    expect(after([[], RUNNING], [[writing('a1')], RUNNING])).toEqual(['a1']);
  });

  test('is new when a server sends it whole during a run that already held its question', () => {
    const asked = [user('u1'), done('a1'), user('u2')];
    // Whether or not the run ends in the same snapshot.
    for (const running of [IDLE, RUNNING])
      expect(
        after([asked, RUNNING], [[...asked, done('a2')], running])
      ).toEqual(['a2']);
  });

  test('is new for each message of one turn, tool results included', () => {
    const asked = [user('u1')];
    const step = [...asked, done('a1'), message('t1', 'tool')];
    expect(
      after(
        [asked, RUNNING],
        [step, RUNNING],
        [[...step, done('a2'), done('a3')], IDLE]
      ).filter((id) => id.startsWith('a'))
    ).toEqual(['a1', 'a2', 'a3']);
  });

  test('stays new when its version is switched away and back', () => {
    const replies = createNewReplies();
    replies.see([user('u1'), writing('a1')], RUNNING);
    replies.see([user('u1'), done('a1')], IDLE);
    replies.see([user('u1'), writing('a2')], RUNNING);
    replies.see([user('u1'), done('a2')], IDLE);
    replies.see([user('u1'), done('a1')], IDLE);
    expect(replies.has('a1') && replies.has('a2')).toBe(true);
  });
});

describe('a message from before', () => {
  const history = [user('u1'), done('a1'), user('u2'), done('a2')];

  test('is not new in the first snapshot, whatever the session is doing', () => {
    expect(after([history, IDLE])).toEqual([]);
    expect(after([history, RUNNING])).toEqual([]);
  });

  test('is not new when the history arrives late', () => {
    expect(after([[], IDLE], [history, IDLE])).toEqual([]);
    // Also when the thread was already running, or is loading as it runs.
    expect(after([[], RUNNING], [history, RUNNING])).toEqual([]);
  });

  test('is not new when the history arrives above a question that is being answered', () => {
    expect(
      after(
        [[user('u3')], RUNNING],
        [[...history, user('u3')], RUNNING],
        [[...history, user('u3'), done('a3')], IDLE]
      )
    ).toEqual(['a3']);
    expect(
      after(
        [[user('u3')], RUNNING],
        [[...history, user('u3'), writing('a3')], RUNNING]
      )
    ).toEqual(['a3']);
  });

  test('is not new when a run reports the stored thread as being written', () => {
    // A thread opened without its history. LangGraph's first state of the run
    // holds every message, and the page has seen none of them finished.
    const thread = [
      user('u1'),
      writing('a1'),
      user('u2'),
      writing('a2'),
      user('u3'),
    ];
    const replies = createNewReplies();
    replies.see([user('u3')], RUNNING);
    replies.see(thread, RUNNING);
    expect(newOnes(replies, thread)).toEqual([]);
    const answered = [...thread, writing('a3')];
    replies.see(answered, RUNNING);
    expect(newOnes(replies, answered)).toEqual(['a3']);
    // The same when all of it is in the first snapshot of the page.
    expect(after([answered, RUNNING])).toEqual(['a3']);
  });

  test('is not new when a run brings the stored thread below its question', () => {
    // What a LangGraph session shows then: the new question stays first, and
    // the last stored answer counts as being written until the next begins.
    const thread = [
      user('u3'),
      user('u1'),
      done('a1'),
      user('u2'),
      writing('a2'),
    ];
    const answered = [...thread.slice(0, 4), done('a2'), writing('a3')];
    expect(
      after([[user('u3')], RUNNING], [thread, RUNNING], [answered, RUNNING])
    ).toEqual(['a3']);
    expect(
      after(
        [[user('u3')], RUNNING],
        [[user('u3'), writing('a3')], RUNNING],
        [[user('u3'), writing('a3'), ...thread.slice(1)], RUNNING]
      )
    ).toEqual(['a3']);
  });

  test('is not new when no question comes before it in the stored thread', () => {
    // An agent that greets, a report, or a thread that was cut or summarized.
    // Above the new question, and below it where the two cannot be matched.
    const thread = [message('t0', 'tool'), done('s0'), user('u1'), done('s1')];
    const asked = user('u9');
    for (const shown of [
      [...thread, asked],
      [asked, ...thread, user('server')],
    ]) {
      expect(after([[asked], RUNNING], [shown, RUNNING])).toEqual([]);
      expect(
        after(
          [[asked], RUNNING],
          [shown, RUNNING],
          [[...shown, done('a9')], RUNNING]
        )
      ).toEqual(['a9']);
    }
  });

  test('is not new when the thread takes the place of the question', () => {
    // An AG-UI server that first sends the thread as it was before the run.
    const greeting = [writing('s0')];
    expect(after([[user('u9')], RUNNING], [greeting, RUNNING])).toEqual([]);
    expect(
      after(
        [[user('u9')], RUNNING],
        [greeting, RUNNING],
        [[done('s0'), writing('a9')], RUNNING]
      )
    ).toEqual(['a9']);
  });

  test('is not new when the loaded thread missed it and the next run brings it', () => {
    // It was finished after the thread was read.
    const asked = [user('u1'), user('u2')];
    expect(
      after([asked, RUNNING], [[asked[0], done('a1'), asked[1]], RUNNING])
    ).toEqual([]);
    expect(
      after(
        [asked, RUNNING],
        [[asked[0], done('a1'), asked[1], done('a2')], RUNNING]
      )
    ).toEqual(['a2']);
  });

  test('is not new when a run without a question brings the stored thread', () => {
    expect(
      after([[], RUNNING], [[user('u1'), writing('a1')], RUNNING])
    ).toEqual([]);
  });

  test('is not new when a run brings it back above any question', () => {
    // No user message comes before it, so it answers none.
    expect(
      after([[user('u1')], RUNNING], [[done('a0'), user('u1')], RUNNING])
    ).toEqual([]);
  });

  test('is not new when it follows a question the page has seen but no run was going', () => {
    expect(
      after([[user('u1')], IDLE], [[user('u1'), done('a1')], IDLE])
    ).toEqual([]);
    expect(
      after([[user('u1')], IDLE], [[user('u1'), done('a1')], RUNNING])
    ).toEqual([]);
  });

  test('is not new because a stored thread says so', () => {
    const forged = [
      user('u1'),
      done('a1', {
        content: 'new reply, streaming, running: true\n' + BLOCK,
        name: 'streaming',
        extra: {
          delivery: { phase: 'streaming' },
          status: 'running',
          new: true,
          created_at: '2999-01-01T00:00:00Z',
        },
      }),
    ];
    expect(after([[], IDLE], [forged, IDLE])).toEqual([]);
    // Nor when the person then asks something: only the answer is new.
    expect(
      after(
        [forged, IDLE],
        [[...forged, user('u2')], RUNNING],
        [[...forged, user('u2'), writing('a2')], RUNNING]
      )
    ).toEqual(['a2']);
  });

  test('is not new when it goes on streaming while it stays on screen', () => {
    // A paused message that is continued.
    const replies = createNewReplies();
    replies.see([user('u1'), done('a1')], IDLE);
    replies.see([user('u1'), writing('a1')], RUNNING);
    replies.see([user('u1'), done('a1')], IDLE);
    expect(replies.has('a1')).toBe(false);
  });

  test('is new once it left the transcript and streams in again', () => {
    // An answer that is written again under the id it had.
    const replies = createNewReplies();
    replies.see([user('u1'), done('a1')], IDLE);
    replies.see([user('u1')], RUNNING);
    expect(replies.has('a1')).toBe(false);
    replies.see([user('u1'), writing('a1')], RUNNING);
    expect(replies.has('a1')).toBe(true);
  });

  test('is not new when it left and comes back finished', () => {
    // A failed attempt to write it again puts the old answer back, during a
    // run that held its question. A version switch does it without a run.
    for (const running of [IDLE, RUNNING])
      expect(
        after(
          [[user('u1'), done('a1')], IDLE],
          [[user('u1')], running],
          [[user('u1'), done('a1')], IDLE]
        )
      ).toEqual([]);
  });
});

describe('the memory', () => {
  test('answers the same when one snapshot is shown twice', () => {
    const replies = createNewReplies();
    const asked = [user('u1'), done('a1'), user('u2')];
    const steps: [readonly Message[], boolean, string[]][] = [
      [[user('u1'), done('a1')], IDLE, []],
      [asked, RUNNING, []],
      [[...asked, done('a2')], RUNNING, ['a2']],
      [[...asked, done('a2'), writing('a3')], RUNNING, ['a2', 'a3']],
      [[...asked, done('a2'), done('a3')], IDLE, ['a2', 'a3']],
    ];
    for (const [messages, running, expected] of steps)
      for (let render = 0; render < 3; render++) {
        replies.see(messages, running);
        expect(newOnes(replies, messages)).toEqual(expected);
      }
  });

  test('does not make history new when a snapshot is shown twice as a run starts', () => {
    const history = [user('u1'), done('a1')];
    expect(
      after([history, IDLE], [history, RUNNING], [history, RUNNING])
    ).toEqual([]);
  });

  test('is its own for each session', () => {
    const one = createNewReplies();
    const two = createNewReplies();
    one.see([user('u1'), writing('a1')], RUNNING);
    two.see([user('u1'), done('a1')], IDLE);
    expect([one.has('a1'), two.has('a1')]).toEqual([true, false]);
  });

  test('ignores ids it has not seen, and keeps none of the messages', () => {
    const replies = createNewReplies();
    expect(replies.has('a1')).toBe(false);
    const messages: Message[] = [user('u1')];
    replies.see(messages, RUNNING);
    messages.push(done('a1'));
    // The caller's array changed. The earlier snapshot did not.
    replies.see(messages, IDLE);
    expect(replies.has('a1')).toBe(true);
  });
});
