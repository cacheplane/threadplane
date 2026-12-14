import { EventType } from '@ag-ui/client';
import { expect, it, vi } from 'vitest';
import type { CompleteOutcome } from '@threadplane/core';
import type { Session } from '@threadplane/ag-ui';
import { createStreamingApplication } from './application';
import type { NativeSnapshot } from './canonical-transcript';

function fixture() {
  const sessions: ReturnType<typeof fakeSession>[] = [];
  const calls: string[] = [];
  const app = createStreamingApplication({
    sessionFactory: (id) => {
      calls.push(id);
      const session = fakeSession(id);
      sessions.push(session);
      return session;
    },
  });
  return { app, sessions, calls };
}
function fakeSession(threadId: string) {
  let snapshot: NativeSnapshot = {
    status: 'idle',
    transcript: [],
    state: {},
    subagents: [],
  };
  const listeners = new Set<() => void>();
  let resolve: ((outcome: CompleteOutcome) => void) | undefined;
  let runCount = 0;
  const publish = (update: Partial<NativeSnapshot>) => {
    snapshot = { ...snapshot, ...update };
    for (const notify of listeners) notify();
  };
  const submit = vi.fn((text: string) => {
    const runId = 'run-' + ++runCount;
    const pending = new Promise<CompleteOutcome>((done) => {
      resolve = done;
    });
    publish({
      status: 'running',
      transcript: [
        ...snapshot.transcript,
        { id: 'human-' + runCount, role: 'user', content: text },
      ],
      run: { id: runId },
    });
    return pending;
  });
  // The native edit: the turn of `messageId` and all after it give way to the new text.
  const edit = vi.fn((messageId: string, text: string) => {
    const at = snapshot.transcript.findIndex((row) => row.id === messageId);
    if (at < 0) return Promise.reject(new Error('Unknown message.'));
    const runId = 'run-' + ++runCount;
    const pending = new Promise<CompleteOutcome>((done) => {
      resolve = done;
    });
    publish({
      status: 'running',
      transcript: [
        ...snapshot.transcript.slice(0, at),
        { id: 'human-' + runCount, role: 'user', content: text },
      ],
      run: { id: runId },
    });
    return pending;
  });
  const stop = vi.fn(async () => {
    resolve?.('aborted');
  });
  const dispose = vi.fn(async () => {
    resolve?.('aborted');
  });
  const session = {
    getSnapshot: () => snapshot,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    submit,
    edit,
    stop,
    dispose,
    resume: vi.fn(async () => 'success' as CompleteOutcome),
    publish,
    finish(
      update: Partial<NativeSnapshot> = {},
      outcome: CompleteOutcome = 'success'
    ) {
      publish({
        status: 'idle',
        transcript: [
          ...snapshot.transcript,
          {
            id: 'answer-' + runCount,
            role: 'assistant',
            content: 'Reply ' + runCount,
          },
        ],
        run: {
          id: snapshot.run!.id,
          outcome,
          terminal: {
            type: EventType.RUN_FINISHED,
            threadId,
            runId: snapshot.run!.id,
          },
        },
        ...update,
      });
      resolve?.(outcome);
    },
  };
  return session satisfies Session;
}

it('creates nothing until Send, retains native history across two runs and New stays lazy', async () => {
  const { app, sessions, calls } = fixture();
  expect(calls).toEqual([]);
  expect(app.getSnapshot()).toMatchObject({
    threadId: null,
    busy: false,
    canSubmit: true,
    rows: [],
  });
  const first = app.submit('  First question  ');
  expect(calls).toHaveLength(1);
  expect(app.getSnapshot()).toMatchObject({ busy: true, canSubmit: false });
  expect(sessions[0].submit).toHaveBeenCalledWith('  First question  ', {
    signal: expect.any(AbortSignal),
  });
  const id = app.getSnapshot().threadId;
  sessions[0].finish();
  await first;
  expect(app.getSnapshot().native).toBe(sessions[0].getSnapshot());
  expect(app.getSnapshot()).toMatchObject({
    busy: false,
    canSubmit: true,
    outcome: 'success',
  });
  expect(app.getSnapshot().rows).toHaveLength(2);
  const second = app.submit('Second question');
  sessions[0].finish();
  await second;
  expect(calls).toHaveLength(1);
  expect(app.getSnapshot().threadId).toBe(id);
  expect(app.getSnapshot().rows).toHaveLength(4);
  await app.newConversation();
  expect(calls).toHaveLength(1);
  expect(app.getSnapshot()).toMatchObject({
    threadId: null,
    rows: [],
    viewGeneration: 1,
    canSubmit: true,
  });
  const third = app.submit('Fresh question');
  expect(calls).toHaveLength(2);
  expect(calls[1]).not.toBe(calls[0]);
  sessions[1].finish();
  await third;
  expect(app.getSnapshot().rows).toHaveLength(2);
  await app.dispose();
});
it('edit replaces its turn and every later one, and the next message continues from it', async () => {
  const { app, sessions } = fixture();
  const first = app.submit('Alpha');
  sessions[0].finish();
  await first;
  const second = app.submit('Beta');
  sessions[0].finish();
  await second;
  expect(app.getSnapshot().rows.map((row) => row.content)).toEqual([
    'Alpha',
    'Reply 1',
    'Beta',
    'Reply 2',
  ]);
  const edited = app.edit('human-1', 'Gamma');
  expect(sessions[0].edit).toHaveBeenCalledExactlyOnceWith('human-1', 'Gamma', {
    signal: expect.any(AbortSignal),
  });
  expect(app.getSnapshot()).toMatchObject({ busy: true, canSubmit: false });
  expect(app.getSnapshot().rows.map((row) => row.content)).toEqual(['Gamma']);
  sessions[0].finish();
  await expect(edited).resolves.toBe(true);
  expect(app.getSnapshot()).toMatchObject({
    busy: false,
    canSubmit: true,
    outcome: 'success',
    error: null,
  });
  expect(app.getSnapshot().rows.map((row) => row.content)).toEqual([
    'Gamma',
    'Reply 3',
  ]);
  // The edited turn is the confirmed history the next turn extends.
  const third = app.submit('Delta');
  sessions[0].finish();
  await third;
  expect(app.getSnapshot()).toMatchObject({ canSubmit: true, outcome: 'success' });
  expect(app.getSnapshot().rows.map((row) => row.content)).toEqual([
    'Gamma',
    'Reply 3',
    'Delta',
    'Reply 4',
  ]);
  expect(sessions).toHaveLength(1);
  await app.dispose();
});
it('edit of the latest message keeps the turns before it', async () => {
  const { app, sessions } = fixture();
  const first = app.submit('Alpha');
  sessions[0].finish();
  await first;
  const second = app.submit('Beta');
  sessions[0].finish();
  await second;
  const edited = app.edit('human-2', 'Gamma');
  sessions[0].finish();
  await expect(edited).resolves.toBe(true);
  expect(app.getSnapshot()).toMatchObject({ canSubmit: true, outcome: 'success' });
  expect(app.getSnapshot().rows.map((row) => row.content)).toEqual([
    'Alpha',
    'Reply 1',
    'Gamma',
    'Reply 3',
  ]);
  await app.dispose();
});
it('edit is refused with nothing sent for an unknown or assistant row, while busy, when blocked and with blank text', async () => {
  const { app, sessions, calls } = fixture();
  await expect(app.edit('human-1', 'Gamma')).resolves.toBe(false);
  expect(calls).toEqual([]);
  expect(app.getSnapshot()).toMatchObject({ busy: false, canSubmit: true });
  const first = app.submit('Alpha');
  await expect(app.edit('human-1', 'Gamma')).resolves.toBe(false);
  sessions[0].finish();
  await first;
  await expect(app.edit('answer-1', 'Gamma')).resolves.toBe(false);
  await expect(app.edit('missing', 'Gamma')).resolves.toBe(false);
  await expect(app.edit('human-1', '   ')).resolves.toBe(false);
  expect(app.getSnapshot()).toMatchObject({ busy: false, canSubmit: true });
  const second = app.submit('Beta');
  await app.stop();
  await second;
  expect(app.getSnapshot()).toMatchObject({ busy: false, canSubmit: false });
  await expect(app.edit('human-1', 'Gamma')).resolves.toBe(false);
  expect(sessions[0].edit).not.toHaveBeenCalled();
  await app.dispose();
});
it('edit on a session without an edit command is refused before admission and leaves the conversation usable', async () => {
  const { app, sessions } = fixture();
  const first = app.submit('Alpha');
  sessions[0].finish();
  await first;
  (sessions[0] as { edit?: unknown }).edit = undefined;
  const settled = app.getSnapshot();
  await expect(app.edit('human-1', 'Gamma')).resolves.toBe(false);
  expect(app.getSnapshot()).toBe(settled);
  expect(app.getSnapshot().canSubmit).toBe(true);
  // The conversation continues: the next message is admitted.
  const next = app.submit('Beta');
  expect(sessions[0].submit).toHaveBeenCalledTimes(2);
  sessions[0].finish();
  await next;
  expect(app.getSnapshot().canSubmit).toBe(true);
  await app.dispose();
});
it('admits before notifications and rejects concurrent Send or New', async () => {
  const { app, sessions } = fixture();
  let called = false;
  app.subscribe(() => {
    if (!called && app.getSnapshot().busy) {
      called = true;
      void app.submit('Reentrant');
      void app.newConversation();
    }
  });
  const pending = app.submit('One');
  await app.submit('Two');
  await app.newConversation();
  expect(sessions).toHaveLength(1);
  expect(sessions[0].submit).toHaveBeenCalledTimes(1);
  sessions[0].finish();
  await pending;
  await app.dispose();
});
it('rejects blank input without creating a session', async () => {
  const { app, calls } = fixture();
  await app.submit(' \n ');
  expect(calls).toEqual([]);
  await app.dispose();
});
it('protects constructor failure and never retries until New', async () => {
  const factory = vi.fn(() => {
    throw new Error('PRIVATE endpoint key');
  });
  const app = createStreamingApplication({ sessionFactory: factory });
  await app.submit('Question');
  await app.submit('Replay');
  expect(factory).toHaveBeenCalledTimes(1);
  expect(app.getSnapshot().canSubmit).toBe(false);
  expect(JSON.stringify(app.getSnapshot())).not.toContain('PRIVATE');
  await app.newConversation();
  await app.submit('New question');
  expect(factory).toHaveBeenCalledTimes(2);
  await app.dispose();
});
it.each(['error', 'interrupted', 'paused', 'aborted'] as const)(
  'requires New after native %s',
  async (outcome) => {
    const { app, sessions } = fixture();
    const pending = app.submit('Question');
    sessions[0].finish({}, outcome);
    await pending;
    await app.submit('Replay');
    expect(app.getSnapshot().canSubmit).toBe(false);
    expect(sessions[0].submit).toHaveBeenCalledTimes(1);
    await app.dispose();
  }
);
it.each([
  'notice',
  'tool',
  'child',
  'pending-tools',
  'wrong-terminal',
  'truncated-prefix',
  'no-terminal',
] as const)(
  'success cannot override unsupported or unconfirmed %s',
  async (kind) => {
    const { app, sessions } = fixture();
    const initial = app.submit('First');
    sessions[0].finish();
    await initial;
    const pending = app.submit('Second');
    const s = sessions[0],
      root = s.getSnapshot();
    if (kind === 'notice')
      s.publish({
        run: {
          ...root.run!,
          legacyInterrupt: {
            type: EventType.CUSTOM,
            name: 'on_interrupt',
            value: {},
          },
        },
      });
    if (kind === 'tool')
      s.publish({
        transcript: [
          ...root.transcript,
          {
            id: 'call-message',
            role: 'assistant',
            content: '',
            toolCalls: [
              {
                id: 'call',
                type: 'function',
                function: { name: 'weather', arguments: '{}' },
              },
            ],
          },
        ],
      });
    if (kind === 'child')
      s.publish({
        subagents: [
          {
            started: {
              type: EventType.SUBAGENT_STARTED,
              subagentRunId: 'child',
              name: 'worker',
            },
          },
        ],
      });
    if (['notice', 'tool', 'child'].includes(kind)) s.publish({ ...root });
    let update: Partial<NativeSnapshot> = {};
    if (kind === 'pending-tools')
      update = {
        run: {
          id: root.run!.id,
          outcome: 'success',
          terminal: {
            type: EventType.RUN_FINISHED,
            threadId: app.getSnapshot().threadId!,
            runId: root.run!.id,
            outcome: { type: 'success', pendingToolCallIds: ['call'] },
          },
        },
      };
    if (kind === 'wrong-terminal')
      update = {
        run: {
          id: root.run!.id,
          outcome: 'success',
          terminal: {
            type: EventType.RUN_FINISHED,
            threadId: 'other',
            runId: root.run!.id,
          },
        },
      };
    if (kind === 'truncated-prefix')
      update = {
        transcript: [
          root.transcript.at(-1)!,
          { id: 'answer-2', role: 'assistant', content: 'Second answer' },
        ],
      };
    if (kind === 'no-terminal')
      update = { run: { id: root.run!.id, outcome: 'success' } };
    s.finish(update);
    await pending;
    expect(app.getSnapshot().canSubmit).toBe(false);
    await app.submit('Replay');
    expect(s.submit).toHaveBeenCalledTimes(2);
    await app.dispose();
  }
);
it('Stop releases active work and fences a late success before a fresh lazy New', async () => {
  const { app, sessions, calls } = fixture();
  const pending = app.submit('Held');
  const old = sessions[0];
  await app.stop();
  await pending;
  const stopped = app.getSnapshot();
  old.finish();
  expect(app.getSnapshot()).toBe(stopped);
  expect(stopped.canSubmit).toBe(false);
  expect(old.stop).toHaveBeenCalledTimes(1);
  expect(old.dispose).toHaveBeenCalledTimes(1);
  await app.newConversation();
  expect(calls).toHaveLength(1);
  const fresh = app.submit('Fresh');
  sessions[1].finish();
  await fresh;
  expect(app.getSnapshot().canSubmit).toBe(true);
  await app.dispose();
});
it('dispose revokes synchronously, is idempotent and rejects future submission', async () => {
  const { app, sessions } = fixture();
  const pending = app.submit('Held');
  const detached = app.getSnapshot(),
    one = app.dispose(),
    two = app.dispose();
  expect(one).toBe(two);
  await one;
  await pending;
  sessions[0].finish();
  await app.submit('After exit');
  expect(app.getSnapshot()).toBe(detached);
  expect(sessions[0].submit).toHaveBeenCalledTimes(1);
  expect(sessions[0].dispose).toHaveBeenCalledTimes(1);
});
it('reentrant factory disposal never installs or dispatches its returned candidate', async () => {
  const candidate = fakeSession('candidate');
  const app = createStreamingApplication({
    sessionFactory: () => {
      void app.dispose();
      return candidate;
    },
  });
  await app.submit('Question');
  await app.dispose();
  expect(candidate.submit).not.toHaveBeenCalled();
  expect(candidate.dispose).toHaveBeenCalledTimes(1);
});
it('New admits replacement before reentrant cleanup and stays lazy', async () => {
  const { app, sessions, calls } = fixture();
  const pending = app.submit('Question');
  sessions[0].finish();
  await pending;
  sessions[0].dispose.mockImplementation(async () => {
    await app.submit('Reentrant');
  });
  await app.newConversation();
  expect(calls).toHaveLength(1);
  expect(app.getSnapshot()).toMatchObject({
    threadId: null,
    rows: [],
    canSubmit: true,
  });
  await app.dispose();
});
it('borrowed native getSnapshot revocation cannot authorize an old result', async () => {
  const { app, sessions } = fixture();
  const pending = app.submit('Question');
  const old = sessions[0],
    read = old.getSnapshot;
  old.getSnapshot = () => {
    void app.stop();
    return read();
  };
  old.finish();
  await pending;
  expect(app.getSnapshot().canSubmit).toBe(false);
  await app.dispose();
});

it('a throwing view subscriber cannot prevent native admission, completion or cleanup', async () => {
  const { app, sessions } = fixture();
  app.subscribe(() => {
    throw new Error('View failure');
  });
  const pending = app.submit('Question');
  expect(sessions).toHaveLength(1);
  sessions[0].finish();
  await pending;
  expect(app.getSnapshot()).toMatchObject({
    busy: false,
    canSubmit: true,
    outcome: 'success',
  });
  await app.dispose();
  expect(sessions[0].dispose).toHaveBeenCalledTimes(1);
});
