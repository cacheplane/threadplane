import { PROTOCOL_VERSION } from '@ag-ui/client';
import { ok } from 'node:assert/strict';
import { describe, expect, it } from 'vitest';
import type { Message } from '@ag-ui/client';
import { createSession, type Session } from './create-session';
import type { SessionSnapshot } from './agent-session';
import { deadline, serveRun, type Exchange } from './testing/http-fixture';

const bounded = deadline(2000, 'Session HTTP milestone timed out');
const serve = () => serveRun('/session', bounded);

function lifecycle(exchange: Exchange, type = 'RUN_STARTED') {
  return { type, threadId: exchange.body.threadId, runId: exchange.body.runId };
}
function envelope(
  owner: Session,
  text: string,
  previous: readonly Message[] = [],
  state: unknown = {},
  threadId = 'thread'
) {
  const value = owner.getSnapshot();
  return {
    threadId,
    runId: value.run?.id,
    protocolVersion: PROTOCOL_VERSION,
    state,
    messages: [
      ...previous,
      { id: value.transcript.at(-1)?.id, role: 'user', content: text },
    ],
    tools: [],
    context: [],
    forwardedProps: {},
  };
}
function until(owner: Session, predicate: (value: SessionSnapshot) => boolean) {
  if (predicate(owner.getSnapshot())) return Promise.resolve();
  return bounded(
    new Promise<void>((resolve) => {
      const off = owner.subscribe(() => {
        if (predicate(owner.getSnapshot())) {
          off();
          resolve();
        }
      });
    })
  );
}

describe('composed private session over held HTTP', () => {
  it('retains all native families and sends an independent complete next envelope', async () => {
    const server = await serve();
    const owner = createSession({ threadId: 'thread', url: server.url });
    const observations: SessionSnapshot[] = [];
    owner.subscribe(() => observations.push(owner.getSnapshot()));
    const first = owner.submit('first');
    let second: Promise<unknown> | undefined;
    try {
      const exchange = await server.next();
      expect(exchange.body).toStrictEqual(envelope(owner, 'first'));
      const user = exchange.body.messages[0];
      exchange.send(
        lifecycle(exchange),
        {
          type: 'SUBAGENT_STARTED',
          subagentRunId: 'child',
          name: 'worker',
          metadata: { native: true },
        },
        {
          type: 'TEXT_MESSAGE_START',
          messageId: 'answer',
          role: 'assistant',
          name: 'named',
          subagentRunId: 'child',
          metadata: { text: [1] },
        },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'answer', delta: 'hello' },
        { type: 'TEXT_MESSAGE_END', messageId: 'answer' },
        {
          type: 'REASONING_MESSAGE_START',
          messageId: 'reason',
          role: 'reasoning',
        },
        {
          type: 'REASONING_MESSAGE_CONTENT',
          messageId: 'reason',
          delta: 'thinking',
        },
        { type: 'REASONING_MESSAGE_END', messageId: 'reason' },
        {
          type: 'TOOL_CALL_START',
          toolCallId: 'call',
          toolCallName: 'search',
          parentMessageId: 'answer',
          subagentRunId: 'child',
        },
        { type: 'TOOL_CALL_ARGS', toolCallId: 'call', delta: '{"query":"x"}' },
        { type: 'TOOL_CALL_END', toolCallId: 'call' },
        {
          type: 'TOOL_CALL_RESULT',
          messageId: 'result',
          toolCallId: 'call',
          content: 'found',
          subagentRunId: 'executor',
          metadata: { result: true },
        },
        {
          type: 'ACTIVITY_SNAPSHOT',
          messageId: 'activity',
          activityType: 'progress',
          content: { count: 1 },
          subagentRunId: 'child',
        },
        {
          type: 'ACTIVITY_DELTA',
          messageId: 'activity',
          activityType: 'progress',
          patch: [{ op: 'replace', path: '/count', value: 2 }],
        },
        {
          type: 'REASONING_ENCRYPTED_VALUE',
          subtype: 'message',
          entityId: 'answer',
          encryptedValue: 'message-bytes',
        },
        {
          type: 'REASONING_ENCRYPTED_VALUE',
          subtype: 'tool-call',
          entityId: 'call',
          encryptedValue: 'call-bytes',
        },
        {
          type: 'STATE_SNAPSHOT',
          snapshot: { count: 1 },
          subagentRunId: 'child',
        },
        {
          type: 'STATE_DELTA',
          delta: [{ op: 'replace', path: '/count', value: 2 }],
          subagentRunId: 'other',
        },
        {
          type: 'SUBAGENT_FINISHED',
          subagentRunId: 'child',
          result: { child: true },
        }
      );
      await Promise.race([
        until(owner, (s) => !!s.subagents[0]?.terminal),
        first.then((outcome) => {
          throw new Error(
            `Premature ${outcome}: ${JSON.stringify(owner.getSnapshot())}`
          );
        }),
      ]);
      const beforeSnapshot = owner.getSnapshot();
      expect(beforeSnapshot.status).toBe('running');
      const answer = beforeSnapshot.transcript.find((m) => m.id === 'answer');
      const result = beforeSnapshot.transcript.find((m) => m.id === 'result');
      expect(answer).toStrictEqual({
        id: 'answer',
        role: 'assistant',
        content: 'hello',
        name: 'named',
        subagentRunId: 'child',
        metadata: { text: [1] },
        encryptedValue: 'message-bytes',
        toolCalls: [
          {
            id: 'call',
            type: 'function',
            function: { name: 'search', arguments: '{"query":"x"}' },
            encryptedValue: 'call-bytes',
          },
        ],
      });
      expect(result).toStrictEqual({
        id: 'result',
        role: 'tool',
        toolCallId: 'call',
        content: 'found',
        subagentRunId: 'executor',
        metadata: { result: true },
      });
      const retained = beforeSnapshot.transcript.filter(
        (m) => m.role === 'activity' || m.role === 'reasoning'
      );
      const terminal = {
        ...lifecycle(exchange, 'RUN_FINISHED'),
        result: { native: [1] },
        outcome: {
          type: 'interrupt',
          interrupts: [
            {
              id: 'approval',
              reason: 'confirm',
              message: 'Proceed?',
              toolCallId: 'call',
              subagentRunId: 'child',
              responseSchema: { type: 'boolean' },
              expiresAt: '2030-01-01',
              metadata: { native: [2] },
            },
          ],
        },
        timestamp: 123,
        metadata: { root: true },
      };
      exchange.send(
        { type: 'MESSAGES_SNAPSHOT', messages: [user, answer, result] },
        terminal
      );
      expect(await bounded(first)).toBe('paused');
      await bounded(exchange.closed);
      const settled = owner.getSnapshot();
      expect(settled.run?.terminal).toStrictEqual(terminal);
      expect(
        settled.transcript.filter(
          (m) => m.role === 'activity' || m.role === 'reasoning'
        )
      ).toEqual(retained);
      expect(settled.transcript.find((m) => m.role === 'reasoning')).toBe(
        retained.find((m) => m.role === 'reasoning')
      );
      expect(settled.state).toEqual({ count: 2 });
      if (settled.decision?.kind !== 'native')
        throw new Error('Missing native pause');
      second = owner.resume([
        { interruptId: 'approval', status: 'resolved', value: true },
      ]);
      const next = await server.next(1);
      expect(next.body).toStrictEqual({
        threadId: 'thread',
        runId: owner.getSnapshot().run?.id,
        protocolVersion: PROTOCOL_VERSION,
        state: { count: 2 },
        messages: settled.transcript.filter((m) => m.role !== 'activity'),
        resume: [
          { interruptId: 'approval', status: 'resolved', payload: true },
        ],
        tools: [],
        context: [],
        forwardedProps: {},
      });
      expect(next.body.runId).not.toBe(exchange.body.runId);
      expect(
        new Set(
          [...exchange.body.messages, ...next.body.messages].map((m) => m.id)
        ).size
      ).toBe(next.body.messages.length);
      // The resumed invocation observes no children yet; the finished one is
      // history, and still listed as a child agent with its own records.
      const carried = owner.getSnapshot().subagents;
      expect(carried).toHaveLength(1);
      expect(carried[0]).toMatchObject({
        id: 'child',
        status: 'complete',
        earlier: true,
      });
      expect(carried[0].messages).toEqual(settled.subagents[0].messages);
      expect(carried[0].started).toBe(settled.subagents[0].started);
      expect(settled.subagents[0]).not.toHaveProperty('earlier');
      expect(settled).not.toHaveProperty('earlierSubagents');
      expect(settled.subagents[0].terminal?.type).toBe('SUBAGENT_FINISHED');
      // History keeps the child's protocol evidence, by reference, without
      // the core child fields the current run's list adds.
      const { started, terminal: finished } = settled.subagents[0];
      expect(owner.getSnapshot().earlierSubagents).toStrictEqual([
        { started, terminal: finished },
      ]);
      expect(owner.getSnapshot().earlierSubagents?.[0].started).toBe(started);
      expect(owner.getSnapshot().earlierSubagents?.[0].terminal).toBe(finished);
      expect(owner.getSnapshot().run?.terminal).toBeUndefined();
      next.send(lifecycle(next), lifecycle(next, 'RUN_FINISHED'));
      expect(await bounded(second)).toBe('success');
      await bounded(next.closed);
      expect(observations[0].transcript).toEqual([user]);
      expect(beforeSnapshot.run?.terminal).toBeUndefined();
      expect(settled.run?.outcome).toBe('paused');
      expect(server.exchanges).toHaveLength(2);
      // A new turn keeps the history, and a child reusing the ID replaces its record there afterwards.
      const history = owner.getSnapshot().earlierSubagents;
      const third = owner.submit('again');
      const again = await server.next(2);
      expect(owner.getSnapshot().earlierSubagents).toBe(history);
      again.send(
        lifecycle(again),
        { type: 'SUBAGENT_STARTED', subagentRunId: 'child', name: 'again' },
        { type: 'SUBAGENT_FINISHED', subagentRunId: 'child' },
        lifecycle(again, 'RUN_FINISHED')
      );
      expect(await bounded(third)).toBe('success');
      expect(owner.getSnapshot().earlierSubagents).toBe(history);
      const latest = owner.getSnapshot().subagents;
      const reused = {
        started: {
          type: 'SUBAGENT_STARTED',
          subagentRunId: 'child',
          name: 'again',
        },
        terminal: { type: 'SUBAGENT_FINISHED', subagentRunId: 'child' },
      };
      // The new child replaces the earlier one with its ID, and starts with
      // none of that child's records.
      expect(latest).toHaveLength(1);
      expect(latest).toStrictEqual([
        {
          id: 'child',
          name: 'again',
          status: 'complete',
          messages: [],
          toolCalls: [],
          ...reused,
        },
      ]);
      expect(carried[0].messages).not.toEqual([]);
      expect(latest[0].started).toStrictEqual(reused.started);
      expect(latest[0].terminal).toStrictEqual(reused.terminal);
      const fourth = owner.submit('once more');
      const last = await server.next(3);
      expect(owner.getSnapshot().subagents).toStrictEqual([
        {
          id: 'child',
          name: 'again',
          status: 'complete',
          messages: [],
          toolCalls: [],
          ...reused,
          earlier: true,
        },
      ]);
      expect(owner.getSnapshot().earlierSubagents).toStrictEqual([reused]);
      expect(owner.getSnapshot().earlierSubagents?.[0].started).toBe(
        latest[0].started
      );
      last.send(lifecycle(last), lifecycle(last, 'RUN_FINISHED'));
      expect(await bounded(fourth)).toBe('success');
    } finally {
      await owner.dispose();
      await Promise.all([first, second]);
      await server.close();
    }
  });

  it.each([
    ['success', 'success'],
    ['legacy', 'paused'],
    ['error', 'error'],
    ['EOF', 'interrupted'],
    ['state-patch', 'error'],
    ['SDK-reject', 'error'],
    ['foreign', 'error'],
    ['duplicate', 'error'],
  ] as const)(
    'settles %s once without retry or invented native terminal',
    async (ending, expected) => {
      const server = await serve();
      const owner = createSession({
        threadId: 'thread',
        url: server.url,
        interruptMode: ending === 'legacy' ? 'legacy-observation' : 'native',
      });
      const done = owner.submit('one');
      try {
        const exchange = await server.next();
        expect(exchange.body).toStrictEqual(envelope(owner, 'one'));
        const initialTranscript = owner.getSnapshot().transcript;
        exchange.send(lifecycle(exchange));
        if (ending === 'EOF' || ending === 'error')
          exchange.send({
            type: 'SUBAGENT_STARTED',
            subagentRunId: 'open',
            name: 'worker',
          });
        let terminal: unknown;
        if (ending === 'success')
          terminal = {
            ...lifecycle(exchange, 'RUN_FINISHED'),
            outcome: { type: 'success' },
            result: false,
          };
        if (ending === 'legacy')
          terminal = {
            type: 'CUSTOM',
            name: 'on_interrupt',
            value: '[{"literal":true}]',
          };
        if (ending === 'error')
          terminal = {
            type: 'RUN_ERROR',
            message: 'provider failed',
            code: 'E_PROVIDER',
            metadata: { detail: [1] },
          };
        if (terminal) exchange.send(terminal);
        else if (ending === 'EOF') exchange.response.end();
        else if (ending === 'state-patch')
          exchange.send({
            type: 'STATE_DELTA',
            delta: [{ op: 'remove', path: '/missing' }],
          });
        else if (ending === 'SDK-reject')
          exchange.send({
            type: 'TEXT_MESSAGE_CONTENT',
            messageId: 'missing',
            delta: 'invalid sequence',
          });
        else if (ending === 'foreign')
          exchange.send({
            ...lifecycle(exchange, 'RUN_FINISHED'),
            threadId: 'foreign',
          });
        else
          exchange.send({
            type: 'MESSAGES_SNAPSHOT',
            messages: [
              {
                id: 'x',
                role: 'assistant',
                toolCalls: [
                  {
                    id: 'same',
                    type: 'function',
                    function: { name: 'f', arguments: '' },
                  },
                ],
              },
              {
                id: 'y',
                role: 'assistant',
                toolCalls: [
                  {
                    id: 'same',
                    type: 'function',
                    function: { name: 'f', arguments: '' },
                  },
                ],
              },
            ],
          });
        expect(await bounded(done)).toBe(expected);
        await bounded(exchange.closed);
        expect(owner.getSnapshot().run?.terminal).toStrictEqual(terminal);
        expect(owner.getSnapshot().run?.outcome).toBe(expected);
        expect(owner.getSnapshot().status).toBe(
          expected === 'error' || expected === 'interrupted' ? 'error' : 'idle'
        );
        expect(owner.getSnapshot().transcript).toBe(initialTranscript);
        if (ending === 'EOF' || ending === 'error')
          expect(owner.getSnapshot().subagents).toEqual([
            {
              id: 'open',
              name: 'worker',
              status: 'unknown',
              messages: [],
              toolCalls: [],
              started: {
                type: 'SUBAGENT_STARTED',
                subagentRunId: 'open',
                name: 'worker',
              },
            },
          ]);
        expect(server.exchanges).toHaveLength(1);
      } finally {
        await owner.dispose();
        await done;
        await server.close();
      }
    }
  );

  it.each(['stop', 'dispose', 'external', 'replace'] as const)(
    'closes held %s work and isolates a second owner',
    async (command) => {
      const server = await serve();
      const a = createSession({ threadId: 'a', url: server.url });
      const b = createSession({ threadId: 'b', url: server.url });
      const aSeen: SessionSnapshot[] = [];
      const bSeen: SessionSnapshot[] = [];
      a.subscribe(() => aSeen.push(a.getSnapshot()));
      b.subscribe(() => bSeen.push(b.getSnapshot()));
      const signal = new AbortController();
      const first = a.submit('a', { signal: signal.signal });
      const second = b.submit('b');
      let replacement: Promise<unknown> | undefined;
      try {
        const exchanges = await Promise.all([server.next(), server.next(1)]);
        const ae = exchanges.find((e) => e.body.threadId === 'a');
        ok(ae);
        const be = exchanges.find((e) => e.body.threadId === 'b');
        ok(be);
        expect(ae.body).toStrictEqual(envelope(a, 'a', [], {}, 'a'));
        expect(be.body).toStrictEqual(envelope(b, 'b', [], {}, 'b'));
        expect(ae.body.runId).not.toBe(be.body.runId);
        expect(ae.body.messages[0].id).not.toBe(be.body.messages[0].id);
        ae.send(lifecycle(ae), {
          type: 'STATE_SNAPSHOT',
          snapshot: { owner: 'a' },
        });
        be.send(lifecycle(be), {
          type: 'STATE_SNAPSHOT',
          snapshot: { owner: 'b' },
        });
        await Promise.all([
          until(a, (s) => JSON.stringify(s.state) === '{"owner":"a"}'),
          until(b, (s) => JSON.stringify(s.state) === '{"owner":"b"}'),
        ]);
        const bBefore = b.getSnapshot();
        const bCount = bSeen.length;
        const aborted = new AbortController();
        aborted.abort();
        expect(await a.submit('preaborted', { signal: aborted.signal })).toBe(
          'aborted'
        );
        expect(a.getSnapshot().status).toBe('running');
        if (command === 'external') signal.abort();
        else if (command === 'replace') replacement = a.submit('replacement');
        else await bounded(a[command]());
        expect(await bounded(first)).toBe('aborted');
        await bounded(ae.closed);
        const aAfter = a.getSnapshot();
        const aCount = aSeen.length;
        ae.send(
          { type: 'STATE_SNAPSHOT', snapshot: { stale: true } },
          lifecycle(ae, 'RUN_FINISHED')
        );
        expect(b.getSnapshot()).toBe(bBefore);
        expect(bSeen).toHaveLength(bCount);
        be.send(lifecycle(be, 'RUN_FINISHED'));
        expect(await bounded(second)).toBe('success');
        await bounded(be.closed);
        expect(a.getSnapshot()).toBe(aAfter);
        expect(aSeen).toHaveLength(aCount);
        if (replacement) {
          const fresh = await server.next(2);
          expect(fresh.body).toStrictEqual(
            envelope(a, 'replacement', ae.body.messages, { owner: 'a' }, 'a')
          );
          fresh.send(lifecycle(fresh), lifecycle(fresh, 'RUN_FINISHED'));
          expect(await bounded(replacement)).toBe('success');
          await bounded(fresh.closed);
        }
        expect(server.exchanges).toHaveLength(replacement ? 3 : 2);
        if (command === 'dispose') {
          const last = a.getSnapshot();
          let notified = false;
          a.subscribe(() => {
            notified = true;
          });
          expect(await a.submit('ignored')).toBe('aborted');
          expect(a.getSnapshot()).toBe(last);
          expect(notified).toBe(false);
        }
      } finally {
        await Promise.all([a.dispose(), b.dispose()]);
        await Promise.all([first, second, replacement]);
        await server.close();
      }
    }
  );

  const seed: Message[] = [
    {
      id: 'a',
      role: 'assistant',
      content: 'old',
      subagentRunId: 'owner',
      toolCalls: [
        { id: 'c', type: 'function', function: { name: 'f', arguments: '' } },
      ],
    },
    {
      id: 'result',
      role: 'tool',
      toolCallId: 'c',
      content: 'old',
      subagentRunId: 'executor',
    },
    {
      id: 'activity',
      role: 'activity',
      activityType: 'p',
      content: { count: 0 },
      subagentRunId: 'owner',
    },
  ];
  it('ignores a tagged activity delta aimed at retained nonactivity history without input echo', async () => {
    const server = await serve();
    const owner = createSession({
      threadId: 'thread',
      url: server.url,
      messages: seed,
    });
    const done = owner.submit('one');
    try {
      const exchange = await server.next();
      expect(exchange.body).toStrictEqual(
        envelope(
          owner,
          'one',
          seed.filter((m) => m.role !== 'activity')
        )
      );
      const previous = owner.getSnapshot().transcript;
      exchange.send(
        lifecycle(exchange),
        {
          type: 'ACTIVITY_DELTA',
          messageId: 'a',
          activityType: 'p',
          patch: [],
          subagentRunId: 'different',
        },
        lifecycle(exchange, 'RUN_FINISHED')
      );
      expect(await bounded(done)).toBe('success');
      await bounded(exchange.closed);
      expect(owner.getSnapshot().transcript).toBe(previous);
    } finally {
      await owner.dispose();
      await done;
      await server.close();
    }
  });
  it.each([
    {
      type: 'TEXT_MESSAGE_START',
      messageId: 'a',
      role: 'assistant',
      subagentRunId: 'other',
    },
    {
      type: 'TOOL_CALL_START',
      toolCallId: 'c',
      toolCallName: 'f',
      subagentRunId: 'other',
    },
    {
      type: 'TOOL_CALL_START',
      toolCallId: 'new',
      parentMessageId: 'a',
      toolCallName: 'f',
      subagentRunId: 'other',
    },
    {
      type: 'ACTIVITY_DELTA',
      messageId: 'activity',
      activityType: 'p',
      patch: [{ op: 'replace', path: '/count', value: 1 }],
      subagentRunId: 'other',
    },
    {
      type: 'TOOL_CALL_RESULT',
      messageId: 'result',
      toolCallId: 'c',
      content: 'changed',
      subagentRunId: 'owner',
    },
  ])(
    'rejects retained $type ownership conflict on second submit without input echo',
    async (event) => {
      const server = await serve();
      const owner = createSession({ threadId: 'thread', url: server.url });
      const first = owner.submit('one');
      let second: Promise<unknown> | undefined;
      try {
        const e = await server.next();
        expect(e.body).toStrictEqual(envelope(owner, 'one'));
        e.send(
          lifecycle(e),
          { type: 'MESSAGES_SNAPSHOT', messages: seed },
          lifecycle(e, 'RUN_FINISHED')
        );
        expect(await bounded(first)).toBe('success');
        await bounded(e.closed);
        second = owner.submit('two');
        const next = await server.next(1);
        const previous = owner.getSnapshot().transcript;
        expect(next.body).toStrictEqual(
          envelope(
            owner,
            'two',
            seed.filter((m) => m.role !== 'activity')
          )
        );
        next.send(lifecycle(next), event);
        expect(await bounded(second)).toBe('error');
        await bounded(next.closed);
        expect(owner.getSnapshot().transcript).toBe(previous);
        expect(owner.getSnapshot().run?.terminal).toBeUndefined();
        expect(server.exchanges).toHaveLength(2);
      } finally {
        await owner.dispose();
        await Promise.all([first, second]);
        await server.close();
      }
    }
  );

  it.each([
    'matching',
    'untagged',
    'authoritative',
    'untagged-then-explicit',
  ] as const)(
    'second submit %s follows retained admission and upstream limits without input echo',
    async (mode) => {
      const server = await serve();
      const owner = createSession({ threadId: 'thread', url: server.url });
      const first = owner.submit('one');
      let second: Promise<unknown> | undefined;
      try {
        const e = await server.next();
        expect(e.body).toStrictEqual(envelope(owner, 'one'));
        e.send(
          lifecycle(e),
          { type: 'MESSAGES_SNAPSHOT', messages: seed },
          lifecycle(e, 'RUN_FINISHED')
        );
        expect(await bounded(first)).toBe('success');
        await bounded(e.closed);
        second = owner.submit('two');
        const next = await server.next(1);
        expect(next.body).toStrictEqual(
          envelope(
            owner,
            'two',
            seed.filter((m) => m.role !== 'activity')
          )
        );
        next.send(lifecycle(next));
        const tag =
          mode === 'matching'
            ? { subagentRunId: 'owner' }
            : mode === 'authoritative'
            ? { subagentRunId: 'new' }
            : {};
        if (mode === 'authoritative')
          next.send({
            type: 'MESSAGES_SNAPSHOT',
            messages: [
              {
                id: 'a',
                role: 'assistant',
                content: 'replaced',
                subagentRunId: 'new',
              },
            ],
          });
        next.send(
          {
            type: 'TEXT_MESSAGE_START',
            messageId: 'a',
            role: 'assistant',
            ...tag,
          },
          {
            type: 'TEXT_MESSAGE_CONTENT',
            messageId: 'a',
            delta: '+',
            ...(mode === 'untagged-then-explicit'
              ? { subagentRunId: 'owner' }
              : tag),
          },
          { type: 'TEXT_MESSAGE_END', messageId: 'a', ...tag },
          lifecycle(next, 'RUN_FINISHED')
        );
        expect(await bounded(second)).toBe(
          mode === 'untagged-then-explicit' ? 'error' : 'success'
        );
        await bounded(next.closed);
        expect(
          owner.getSnapshot().transcript.find((m) => m.id === 'a')?.content
        ).toBe(
          mode === 'authoritative'
            ? 'replaced+'
            : mode === 'untagged-then-explicit'
            ? 'old'
            : 'old+'
        );
      } finally {
        await owner.dispose();
        await Promise.all([first, second]);
        await server.close();
      }
    }
  );
  it.each(['matching', 'untagged'] as const)(
    'second submit %s tool reopening preserves issuer and distinct result executor',
    async (mode) => {
      const server = await serve();
      const owner = createSession({ threadId: 'thread', url: server.url });
      const first = owner.submit('one');
      let second: Promise<unknown> | undefined;
      try {
        const e = await server.next();
        expect(e.body).toStrictEqual(envelope(owner, 'one'));
        e.send(
          lifecycle(e),
          { type: 'MESSAGES_SNAPSHOT', messages: seed },
          lifecycle(e, 'RUN_FINISHED')
        );
        expect(await bounded(first)).toBe('success');
        await bounded(e.closed);
        second = owner.submit('two');
        const next = await server.next(1);
        expect(next.body).toStrictEqual(
          envelope(
            owner,
            'two',
            seed.filter((m) => m.role !== 'activity')
          )
        );
        const tag = mode === 'matching' ? { subagentRunId: 'owner' } : {};
        next.send(
          lifecycle(next),
          {
            type: 'TOOL_CALL_START',
            toolCallId: 'c',
            toolCallName: 'f',
            ...tag,
          },
          { type: 'TOOL_CALL_ARGS', toolCallId: 'c', delta: 'literal', ...tag },
          { type: 'TOOL_CALL_END', toolCallId: 'c', ...tag },
          {
            type: 'TOOL_CALL_RESULT',
            messageId: 'result',
            toolCallId: 'c',
            content: 'updated',
            subagentRunId: 'executor',
          },
          lifecycle(next, 'RUN_FINISHED')
        );
        expect(await bounded(second)).toBe('success');
        await bounded(next.closed);
        expect(
          owner.getSnapshot().transcript.find((m) => m.id === 'a')
        ).toMatchObject({
          subagentRunId: 'owner',
          toolCalls: [{ function: { arguments: 'literal' } }],
        });
        expect(
          owner.getSnapshot().transcript.find((m) => m.id === 'result')
        ).toMatchObject({ subagentRunId: 'executor', content: 'updated' });
      } finally {
        await owner.dispose();
        await Promise.all([first, second]);
        await server.close();
      }
    }
  );
});

it.each(['at once', 'in pieces'] as const)(
  'arguments nested too deeply, sent %s, cost only their own call',
  async (sent) => {
    const server = await serve();
    const owner = createSession({ threadId: 'thread', url: server.url });
    // What a view does: read the snapshot on every change.
    let read = 0;
    owner.subscribe(() => void (read += owner.getSnapshot().toolCalls.length));
    const deep = '{"a":'.repeat(20_000) + '1' + '}'.repeat(20_000);
    const parts =
      sent === 'at once' ? [deep] : [deep.slice(0, 60_000), deep.slice(60_000)];
    const tool = (id: string, args: string[], content: string) => [
      { type: 'TOOL_CALL_START', toolCallId: id, toolCallName: 'f' },
      ...args.map((delta) => ({ type: 'TOOL_CALL_ARGS', toolCallId: id, delta })),
      { type: 'TOOL_CALL_END', toolCallId: id },
      { type: 'TOOL_CALL_RESULT', messageId: 'r-' + id, toolCallId: id, content },
    ];
    const reply = (messageId: string, delta: string) => [
      { type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId, delta },
      { type: 'TEXT_MESSAGE_END', messageId },
    ];
    try {
      const first = owner.submit('one');
      const e = await server.next();
      e.send(
        lifecycle(e),
        ...tool('deep', parts, 'done'),
        ...tool('next', ['{"b":1}'], 'done'),
        ...reply('m1', 'First.'),
        lifecycle(e, 'RUN_FINISHED')
      );
      expect(await bounded(first)).toBe('success');
      const second = owner.submit('two');
      const again = await server.next(1);
      again.send(
        lifecycle(again),
        ...reply('m2', 'Second.'),
        lifecycle(again, 'RUN_FINISHED')
      );
      expect(await bounded(second)).toBe('success');
      const { toolCalls, messages } = owner.getSnapshot();
      expect(toolCalls).toMatchObject([
        { id: 'deep', status: 'complete', args: undefined, result: 'done' },
        { id: 'next', status: 'complete', args: { b: 1 }, result: 'done' },
      ]);
      expect(messages.map((message) => message.content)).toEqual(
        expect.arrayContaining(['First.', 'Second.'])
      );
      expect(read).toBeGreaterThan(0);
    } finally {
      await owner.dispose();
      await server.close();
    }
  }
);
