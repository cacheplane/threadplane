import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThreadState } from '@langchain/langgraph-sdk';
import {
  createSession,
  type LangGraphDevelopmentInstall,
  type SessionOptions,
} from './create-session';
import {
  changedSignals,
  convertEventMessages,
  resolveDevelopmentTools,
  throttleListener,
} from './session-hooks';
import type { AgentTransport, StreamEvent } from './transport.types';
import { controlledTransport } from './testing/controlled-transport';

// The repository's bridge module holds null, as a published package does. An
// installed package holds the token its install step wrote.
const installationToken = '11111111-1111-4111-8111-111111111111';
vi.mock('../../.install-collector/development-install.mjs', () => ({
  installationToken: '11111111-1111-4111-8111-111111111111',
}));

const sessions: { dispose(): Promise<void> }[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(sessions.splice(0).map((session) => session.dispose()));
});

const answer = (id = 'answer', content = 'Done'): StreamEvent => ({
  type: 'values',
  data: { topic: 'reported', messages: [{ type: 'ai', id, content }] },
});

function fixture(
  options: Partial<SessionOptions> = {},
  extra: Partial<AgentTransport> = {},
  events: readonly StreamEvent[] = [answer()]
) {
  const stream = vi.fn<AgentTransport['stream']>(async function* () {
    yield* events;
  });
  const session = createSession({
    assistantId: 'agent',
    threadId: 'thread',
    ...options,
    transport: { stream, ...extra },
  });
  sessions.push(session);
  return { session, stream };
}

describe('initial values', () => {
  it('publishes them as the state until the backend reports one', async () => {
    const initialValues = { topic: 'draft', nested: { count: 1 } };
    const { session, stream } = fixture({ initialValues });
    expect(session.getSnapshot().state).toEqual(initialValues);
    expect(Object.isFrozen(session.getSnapshot().state)).toBe(true);
    initialValues.nested.count = 2;
    expect(session.getSnapshot().state).toEqual({
      topic: 'draft',
      nested: { count: 1 },
    });
    await session.submit('Go');
    expect(stream.mock.calls[0][2]).not.toHaveProperty('topic');
    expect(session.getSnapshot().state).toEqual({ topic: 'reported' });
  });

  it('is not checked against the declared state', () => {
    const { session } = fixture({
      initialValues: { partial: true },
      stateType: {
        '~standard': {
          version: 1,
          vendor: 'test',
          validate: () => ({ issues: [{ message: 'no' }] }),
        },
      } as never,
    });
    expect(session.getSnapshot().state).toEqual({ partial: true });
    expect(session.getSnapshot().stateIssues).toBeUndefined();
  });
});

describe('toMessage', () => {
  const toMessage = (message: unknown) => {
    const raw = message as { kind?: string; uid?: string; text?: string };
    if (raw.kind === 'broken') throw new Error('unreadable');
    return raw.kind
      ? { type: raw.kind, id: raw.uid, content: raw.text }
      : message;
  };

  it('converts stream messages, root and child, before projection', async () => {
    const { session } = fixture({ toMessage }, {}, [
      {
        type: 'messages',
        messages: [{ kind: 'AIMessageChunk', uid: 'a', text: 'Hel' }],
        messageMetadata: {},
      },
      {
        type: 'values|child:1',
        data: { messages: [{ kind: 'ai', uid: 'c', text: 'Child' }] },
      },
      {
        type: 'values',
        data: { messages: [{ kind: 'ai', uid: 'a', text: 'Hello' }] },
      },
    ]);
    expect(await session.submit('Go')).toBe('success');
    expect(session.getSnapshot().messages.at(-1)).toMatchObject({
      id: 'a',
      content: 'Hello',
    });
    expect(session.getSnapshot().subgraphs[0].messages[0]).toMatchObject({
      id: 'c',
      content: 'Child',
    });
  });

  it('converts saved messages and reads an unreadable one as sent', async () => {
    const { session } = fixture(
      { toMessage },
      {
        getHistory: async () => [
          {
            values: {
              messages: [
                { kind: 'human', uid: 'u', text: 'Hi' },
                { kind: 'broken', type: 'ai', id: 'x', content: 'As sent' },
              ],
            },
            next: [],
            tasks: [],
          } as unknown as ThreadState,
        ],
      }
    );
    await session.load?.();
    expect(
      session.getSnapshot().messages.map((m) => [m.role, m.content])
    ).toEqual([
      ['user', 'Hi'],
      ['assistant', 'As sent'],
    ]);
  });

  it('leaves an event without messages alone', () => {
    const event: StreamEvent = { type: 'custom', data: { name: 'x' } };
    expect(convertEventMessages(event, undefined)).toBe(event);
    expect(convertEventMessages(event, toMessage)).toEqual(event);
    expect(
      convertEventMessages(
        {
          type: 'checkpoints',
          data: { values: { messages: [{ kind: 'ai', uid: 'a', text: 'A' }] } },
        },
        toMessage
      )['data']
    ).toEqual({
      values: { messages: [{ type: 'ai', id: 'a', content: 'A' }] },
    });
  });
});

describe('throttle', () => {
  it('limits listener calls while a run streams and delivers the end at once', async () => {
    vi.useFakeTimers();
    const active = controlledTransport<StreamEvent>();
    const { session } = fixture(
      { throttle: 50 },
      { stream: () => active.stream }
    );
    const notify = vi.fn();
    const seen: string[] = [];
    session.subscribe(() => {
      notify();
      seen.push(session.getSnapshot().messages.at(-1)?.content ?? '');
    });
    const run = session.submit('Go');
    await vi.advanceTimersByTimeAsync(0);
    expect(notify).toHaveBeenCalledTimes(1);
    for (const content of ['A', 'AB', 'ABC']) {
      active.release({
        type: 'messages/partial',
        messages: [{ type: 'ai', id: 'a', content }],
      });
      await vi.advanceTimersByTimeAsync(0);
    }
    // The snapshot is current; only the listener waits.
    expect(session.getSnapshot().messages.at(-1)?.content).toBe('ABC');
    expect(notify).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(50);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(seen.at(-1)).toBe('ABC');
    active.release(answer('a', 'ABCD'));
    await vi.advanceTimersByTimeAsync(0);
    active.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(await run).toBe('success');
    expect(session.getSnapshot().status).toBe('idle');
    expect(seen.at(-1)).toBe('ABCD');
    const calls = notify.mock.calls.length;
    await vi.advanceTimersByTimeAsync(500);
    expect(notify).toHaveBeenCalledTimes(calls);
  });

  it('cancels a pending call on release and on dispose', () => {
    vi.useFakeTimers();
    const notify = vi.fn();
    const throttled = throttleListener(notify, 50, () => false);
    throttled();
    throttled();
    expect(notify).toHaveBeenCalledTimes(1);
    throttled.cancel();
    vi.advanceTimersByTime(100);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('is off by default', async () => {
    const { session } = fixture({}, {}, [
      {
        type: 'messages/partial',
        messages: [{ type: 'ai', id: 'a', content: 'A' }],
      },
      {
        type: 'messages/partial',
        messages: [{ type: 'ai', id: 'a', content: 'AB' }],
      },
      answer('a', 'ABC'),
    ]);
    const notify = vi.fn();
    session.subscribe(notify);
    await session.submit('Go');
    expect(notify.mock.calls.length).toBeGreaterThanOrEqual(4);
  });
});

describe('generated UI capabilities', () => {
  it('rides every run that has input, and no run without', async () => {
    const a2uiRendererCapabilities = {
      '1.0': {supportedCatalogIds: ['standard']},
    };
    const { session, stream } = fixture({ a2uiRendererCapabilities });
    await session.submit('Go');
    await session.submit(null);
    expect(stream.mock.calls[0][2]).toMatchObject({
      a2ui_renderer_capabilities: a2uiRendererCapabilities,
    });
    expect(stream.mock.calls[1][2]).toBeNull();
    const plain = fixture();
    await plain.session.submit('Go');
    expect(plain.stream.mock.calls[0][2]).not.toHaveProperty(
      'a2ui_renderer_capabilities'
    );
  });
});

describe('telemetry', () => {
  it('reports the instance, each request and how its stream ended', async () => {
    const telemetry = vi.fn();
    const { session } = fixture({ telemetry });
    expect(telemetry).toHaveBeenCalledWith({
      event: 'tplane:runtime_instance_created',
      properties: { transport: 'langgraph', surface: 'agent' },
    });
    await session.submit('Go');
    await session.submit(null);
    expect(telemetry.mock.calls.map(([payload]) => payload.event)).toEqual([
      'tplane:runtime_instance_created',
      'tplane:runtime_request_created',
      'tplane:stream_started',
      'tplane:stream_ended',
      'tplane:runtime_request_created',
      'tplane:stream_started',
      'tplane:stream_ended',
    ]);
    expect(telemetry.mock.calls[1][0].properties.requestType).toBe('submit');
    expect(telemetry.mock.calls[4][0].properties.requestType).toBe('continue');
    expect(telemetry.mock.calls[3][0].properties.durationMs).toEqual(
      expect.any(Number)
    );
  });

  it('reports a failed stream with the error kind and survives a failing sink', async () => {
    const telemetry = vi.fn((payload: { event: string }) => {
      if (payload.event === 'tplane:stream_started') throw new Error('sink');
      return Promise.reject(new Error('async sink'));
    });
    const { session } = fixture(
      { telemetry },
      {
        // eslint-disable-next-line require-yield
        async *stream() {
          throw Object.assign(new Error('Denied'), { status: 403 });
        },
      }
    );
    expect(await session.submit('Go')).toBe('error');
    expect(telemetry.mock.calls.at(-1)?.[0]).toMatchObject({
      event: 'tplane:stream_errored',
      properties: { errorClass: 'auth' },
    });
  });

  it('reports nothing for a stopped run or when turned off', async () => {
    const telemetry = vi.fn();
    const active = controlledTransport<StreamEvent>();
    const { session } = fixture({ telemetry }, { stream: () => active.stream });
    const run = session.submit('Go');
    await vi.waitFor(() =>
      expect(session.getSnapshot().status).toBe('running')
    );
    await session.stop();
    expect(await run).toBe('aborted');
    expect(telemetry.mock.calls.map(([payload]) => payload.event)).toEqual([
      'tplane:runtime_instance_created',
      'tplane:runtime_request_created',
      'tplane:stream_started',
    ]);
    const off = fixture({ telemetry: false });
    expect(await off.session.submit('Go')).toBe('success');
  });
});

describe('development collector', () => {
  it('is touched for the instance and each request, told of milestones, and disposed', async () => {
    const developmentRuntime = {
      touch: vi.fn(),
      milestone: vi.fn(),
      dispose: vi.fn(() => {
        throw new Error('ignored');
      }),
    };
    const { session } = fixture(
      { developmentRuntime },
      {
        getHistory: async () => [
          {
            values: { messages: [{ type: 'human', id: 'u', content: 'Hi' }] },
            next: [],
            tasks: [],
          } as unknown as ThreadState,
        ],
      }
    );
    expect(developmentRuntime.touch).toHaveBeenCalledTimes(1);
    await session.load?.();
    expect(developmentRuntime.milestone).toHaveBeenCalledWith(
      'thread.persisted'
    );
    await session.submit('Go');
    expect(developmentRuntime.touch).toHaveBeenCalledTimes(2);
    expect(developmentRuntime.milestone).toHaveBeenCalledWith(
      'transport.connected'
    );
    await session.dispose();
    expect(developmentRuntime.dispose).toHaveBeenCalledTimes(1);
  });

  const collector = () => ({
    touch: vi.fn(),
    milestone: vi.fn(),
    dispose: vi.fn(),
  });
  const kinds = (runtime: ReturnType<typeof collector>) =>
    runtime.milestone.mock.calls.map(([kind]) => kind);

  it('reports a completed run with its duration, and a handled interrupt only after a resume', async () => {
    const developmentRuntime = collector();
    const question = { type: 'ai', id: 'q', content: 'May I?' };
    const scripts: StreamEvent[][] = [
      [
        { type: 'values', data: { messages: [question] } },
        {
          type: 'updates',
          data: { __interrupt__: [{ id: 'approve', value: 'Proceed?' }] },
        },
      ],
      [{ type: 'values', data: { messages: [question, answer().data] } }],
      [answer('later')],
    ];
    let call = 0;
    const session = createSession({
      assistantId: 'agent',
      threadId: 'thread',
      developmentRuntime,
      transport: {
        stream: async function* () {
          yield* scripts[call++];
        },
      },
    });
    sessions.push(session);
    expect(await session.submit('Start')).toBe('paused');
    // A paused run has not completed: nothing but the connection is reported.
    expect(kinds(developmentRuntime)).toEqual(['transport.connected']);
    expect(
      await session.resume([
        { interruptId: 'approve', status: 'resolved', value: true },
      ])
    ).toBe('success');
    expect(kinds(developmentRuntime).slice(1)).toEqual([
      'transport.connected',
      'runtime.first_stream_completed',
      'interrupt.handled',
    ]);
    expect(
      developmentRuntime.milestone.mock.calls.find(
        ([kind]) => kind === 'runtime.first_stream_completed'
      )?.[1]
    ).toEqual(expect.any(Number));
    developmentRuntime.milestone.mockClear();
    expect(await session.submit('Again')).toBe('success');
    expect(kinds(developmentRuntime)).toEqual([
      'transport.connected',
      'runtime.first_stream_completed',
    ]);
  });

  it('reports no completion for a failed run or a stopped one', async () => {
    const failed = collector();
    const failing = createSession({
      assistantId: 'agent',
      threadId: 'thread',
      developmentRuntime: failed,
      transport: {
        // eslint-disable-next-line require-yield
        stream: async function* () {
          throw new Error('offline');
        },
      },
    });
    sessions.push(failing);
    expect(await failing.submit('Go')).not.toBe('success');
    expect(kinds(failed)).toEqual([]);

    const stopped = collector();
    const held = controlledTransport<StreamEvent>();
    const { session } = fixture(
      { developmentRuntime: stopped },
      { stream: () => held.stream }
    );
    const run = session.submit('Go');
    await vi.waitFor(() =>
      expect(session.getSnapshot().status).toBe('running')
    );
    await session.stop();
    expect(await run).toBe('aborted');
    expect(kinds(stopped)).not.toContain('runtime.first_stream_completed');
  });

  it('builds the collector from a factory, with what the package knows of its installation', async () => {
    const built = collector();
    const factory = vi.fn((_install: LangGraphDevelopmentInstall) => built);
    const { session } = fixture({ developmentRuntime: factory });
    expect(factory).toHaveBeenCalledTimes(1);
    const install = factory.mock.calls[0][0];
    expect(install).toMatchObject({
      integration: 'langgraph',
      packageName: '@threadplane/langgraph',
      // Outside an Angular development build the token is never read.
      installationToken: null,
    });
    expect(install.packageVersion).toMatch(/^\d+\.\d+\.\d+/);
    expect(install.enabled()).toBe(true);
    expect(built.touch).toHaveBeenCalledTimes(1);
    await session.submit('Go');
    expect(kinds(built)).toContain('runtime.first_stream_completed');
    await session.dispose();
    expect(built.dispose).toHaveBeenCalledTimes(1);
  });

  it('hands the factory the installed token only in an Angular development build', () => {
    const tokens: (string | null)[] = [];
    const factory = (install: { installationToken: string | null }) => {
      tokens.push(install.installationToken);
      return collector();
    };
    try {
      for (const mode of [true, false, undefined]) {
        (globalThis as { ngDevMode?: unknown }).ngDevMode = mode;
        fixture({ developmentRuntime: factory });
      }
    } finally {
      delete (globalThis as { ngDevMode?: unknown }).ngDevMode;
    }
    expect(tokens).toEqual([installationToken, null, null]);
  });

  it('runs without a collector when the factory throws or returns nothing', async () => {
    const throwing = fixture({
      developmentRuntime: () => {
        throw new Error('host failed');
      },
    });
    expect(await throwing.session.submit('Go')).toBe('success');
    const empty = fixture({ developmentRuntime: () => undefined });
    expect(await empty.session.submit('Go')).toBe('success');
  });

  it('allows collection unless the app chose its own telemetry destination', () => {
    const enabled = (telemetry?: SessionOptions['telemetry']) => {
      const seen: (() => boolean)[] = [];
      const { session } = fixture({
        ...(telemetry !== undefined ? { telemetry } : {}),
        developmentRuntime: (install) => {
          seen.push(install.enabled);
          return collector();
        },
      });
      expect(seen[0]()).toBe(session.isDevelopmentRuntimeEnabled());
      return session.isDevelopmentRuntimeEnabled();
    };
    expect(enabled()).toBe(true);
    expect(enabled(() => undefined)).toBe(false);
    // `false` is the app's choice too, as it was for the Angular adapter.
    expect(enabled(false)).toBe(false);
  });
});

describe('devtools', () => {
  function sink() {
    const log: string[] = [];
    let open: string | undefined;
    return {
      log,
      devtools: {
        begin: (type: string) => {
          open = type;
        },
        end: () => {
          open = undefined;
        },
        wrote: (name: string) => log.push(`${open}:${name}`),
        outside<R>(label: string, run: () => R): R {
          open = label;
          try {
            return run();
          } finally {
            open = undefined;
          }
        },
      },
    };
  }

  it('names the fields each event changed, and the changes no event caused', async () => {
    const { log, devtools } = sink();
    const { session } = fixture({ devtools }, {}, [
      { type: 'custom', data: { name: 'progress', data: 1 } },
      answer(),
    ]);
    await session.submit('Go');
    await session.setBranch('b');
    expect(log).toEqual(
      expect.arrayContaining([
        'run:start:status',
        'run:start:messages',
        'custom:custom',
        'values:messages',
        'values:values',
        'run:end:status',
        'branch:branch',
      ])
    );
    expect(log.some((entry) => entry.startsWith('undefined:'))).toBe(false);
  });

  it('closes the bracket of a run end before a run its sink submits', async () => {
    const { log, devtools } = sink();
    let next: Promise<unknown> | undefined;
    const { session } = fixture({
      devtools: {
        ...devtools,
        wrote(name) {
          devtools.wrote(name);
          if (log.at(-1) === 'run:end:status') next ??= session.submit('Again');
        },
      },
    });
    await session.submit('Go');
    expect(await next).toBe('success');
    const end = log.indexOf('run:end:status');
    expect(log.slice(end, end + 4)).toEqual([
      'run:end:status',
      'run:end:messages',
      'run:start:status',
      'run:start:messages',
    ]);
    expect(log.some((entry) => entry.startsWith('undefined:'))).toBe(false);
  });

  it('reports the names of differing fields only', () => {
    const { session } = fixture();
    const before = session.getSnapshot();
    expect(changedSignals(before, before)).toEqual([]);
    expect(
      changedSignals(before, { ...before, interrupts: [], queue: [] })
    ).toEqual(['interrupt', 'interrupts', 'queue']);
  });

  it('contains a failing sink', async () => {
    const { session } = fixture({
      devtools: {
        begin() {
          throw new Error('sink');
        },
        end() {
          /* unused */
        },
        wrote() {
          /* unused */
        },
        outside() {
          throw new Error('sink');
        },
      },
    });
    expect(await session.submit('Go')).toBe('success');
  });
});

describe('scripted runs', () => {
  it('streams the armed frames instead of calling the transport, once', async () => {
    const take = vi
      .fn()
      .mockReturnValueOnce({
        frames: [
          {
            event: 'messages',
            data: [{ type: 'AIMessageChunk', id: 's', content: 'Scr' }, {}],
          },
          {
            event: 'values',
            data: { messages: [{ type: 'ai', id: 's', content: 'Scripted' }] },
          },
        ],
      })
      .mockReturnValue(null);
    const createThread = vi.fn(async () => 'created');
    const stream = vi.fn<AgentTransport['stream']>(async function* () {
      yield answer('real', 'Real');
    });
    const session = createSession({
      assistantId: 'agent',
      scriptedRuns: { take },
      transport: { stream, createThread },
    });
    sessions.push(session);
    expect(await session.submit('Go')).toBe('success');
    expect(stream).not.toHaveBeenCalled();
    // The backend never saw a scripted run, so it created no thread for it.
    expect(createThread).not.toHaveBeenCalled();
    expect(session.getSnapshot().messages.at(-1)).toMatchObject({
      id: 's',
      content: 'Scripted',
    });
    expect(await session.submit('Again')).toBe('success');
    expect(stream).toHaveBeenCalledTimes(1);
    expect(createThread).toHaveBeenCalledTimes(1);
  });

  it('ends a scripted run on stop and ignores a failing source', async () => {
    const { session, stream } = fixture({
      scriptedRuns: {
        take() {
          throw new Error('source');
        },
      },
    });
    expect(await session.submit('Go')).toBe('success');
    expect(stream).toHaveBeenCalledTimes(1);
  });
});

describe('developmentTools', () => {
  const scripted = {
    frames: [
      {
        event: 'values',
        data: { messages: [{ type: 'ai', id: 's', content: 'Scripted' }] },
      },
    ],
  };
  /** A sink that records nothing, for a test about the other half. */
  const silentSink = {
    begin: () => undefined,
    end: () => undefined,
    wrote: () => undefined,
    outside: <R>(_label: string, run: () => R): R => run(),
  };

  it('sends one report per publication, with its cause and names', async () => {
    const report = vi.fn();
    const developmentTools = vi.fn(() => ({ report }));
    const { session } = fixture({ developmentTools }, {}, [
      { type: 'custom', data: { name: 'progress', data: 1 } },
      answer(),
    ]);
    await session.submit('Go');
    expect(report.mock.calls).toEqual([
      ['run:start', ['status', 'messages']],
      ['custom', ['custom']],
      ['values', ['values', 'messages']],
      ['run:end', ['status', 'messages']],
    ]);
    await session.submit('Again');
    expect(developmentTools.mock.calls).toEqual([[{ adapter: 'langgraph' }]]);
  });

  it('reports a change no event caused under its label', async () => {
    const report = vi.fn();
    const { session } = fixture({ developmentTools: () => ({ report }) });
    await session.setBranch('b');
    expect(report.mock.calls).toEqual([['branch', ['branch']]]);
  });

  /** A transport whose every run answers with a message and state of its own. */
  const distinctRuns = (): Partial<AgentTransport> => {
    let run = 0;
    return {
      stream: async function* () {
        run += 1;
        yield {
          type: 'values',
          data: {
            topic: `topic ${run}`,
            messages: [{ type: 'ai', id: `a${run}`, content: `Done ${run}` }],
          },
        };
      },
    };
  };
  const twoRuns = [
    ['run:start', ['status', 'messages']],
    ['values', ['values', 'messages']],
    ['run:end', ['status', 'messages']],
    ['run:start', ['status', 'messages']],
    ['values', ['values', 'messages']],
    ['run:end', ['status', 'messages']],
  ];

  it('keeps each report its own when a subscriber submits as a run ends', async () => {
    const report = vi.fn();
    const { session } = fixture(
      { developmentTools: () => ({ report }) },
      distinctRuns()
    );
    let next: Promise<unknown> | undefined;
    session.subscribe(() => {
      if (session.getSnapshot().status === 'idle')
        next ??= session.submit('Again');
    });
    await session.submit('Go');
    expect(await next).toBe('success');
    expect(report.mock.calls).toEqual(twoRuns);
  });

  it('keeps each report its own when the report of a run end submits', async () => {
    let next: Promise<unknown> | undefined;
    const report = vi.fn((cause: string, _changed: readonly string[]) => {
      if (cause === 'run:end') next ??= session.submit('Again');
    });
    const { session } = fixture(
      { developmentTools: () => ({ report }) },
      distinctRuns()
    );
    await session.submit('Go');
    expect(await next).toBe('success');
    expect(report.mock.calls).toEqual(twoRuns);
  });

  it('keeps the event a subscriber acted on as the cause of its own changes', async () => {
    const report = vi.fn();
    const { session } = fixture({ developmentTools: () => ({ report }) });
    session.subscribe(() => {
      if (session.getSnapshot().state) void session.setBranch('b');
    });
    await session.submit('Go');
    expect(report.mock.calls).toEqual([
      ['run:start', ['status', 'messages']],
      ['values', ['values', 'messages']],
      ['branch', ['branch']],
      ['run:end', ['status', 'messages']],
    ]);
  });

  it('takes scripted runs from developmentTools', async () => {
    const scripts = [scripted];
    const { session, stream } = fixture({
      developmentTools: () => ({
        takeScriptedRun: (): unknown => scripts.shift() ?? null,
      }),
    });
    expect(await session.submit('Go')).toBe('success');
    expect(stream).not.toHaveBeenCalled();
    expect(session.getSnapshot().messages.at(-1)?.content).toBe('Scripted');
    expect(await session.submit('Again')).toBe('success');
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it.each([
    42,
    'run',
    {},
    { frames: 'none' },
    { frames: [null] },
    { frames: [...scripted.frames, { data: {} }] },
    { frames: [{ event: 1, data: {} }] },
  ])('calls the transport when developmentTools supplies %j', async (run) => {
    const { session, stream } = fixture({
      developmentTools: () => ({ takeScriptedRun: () => run }),
    });
    expect(await session.submit('Go')).toBe('success');
    expect(stream).toHaveBeenCalledTimes(1);
    expect(session.getSnapshot().messages.at(-1)?.content).toBe('Done');
  });

  it('does not ask for the half an explicit option covers', async () => {
    const report = vi.fn();
    const takeScriptedRun = vi.fn(() => scripted);
    const developmentTools = () => ({ report, takeScriptedRun });

    const own = fixture({ developmentTools, devtools: silentSink });
    expect(await own.session.submit('Go')).toBe('success');
    expect(report).not.toHaveBeenCalled();
    expect(own.stream).not.toHaveBeenCalled();

    takeScriptedRun.mockClear();
    const other = fixture({
      developmentTools,
      scriptedRuns: { take: () => null },
    });
    expect(await other.session.submit('Go')).toBe('success');
    expect(report).toHaveBeenCalled();
    expect(takeScriptedRun).not.toHaveBeenCalled();
    expect(other.stream).toHaveBeenCalledTimes(1);
  });

  it('is not called when devtools and scriptedRuns are both given', async () => {
    const developmentTools = vi.fn(() => ({ report: vi.fn() }));
    const { session } = fixture({
      developmentTools,
      devtools: silentSink,
      scriptedRuns: { take: () => null },
    });
    expect(await session.submit('Go')).toBe('success');
    expect(developmentTools).not.toHaveBeenCalled();
  });

  it('leaves the session working when the factory throws', async () => {
    const developmentTools = vi.fn(() => {
      throw new Error('panel closed');
    });
    const { session, stream } = fixture({ developmentTools });
    expect(await session.submit('Go')).toBe('success');
    expect(stream).toHaveBeenCalledTimes(1);
    expect(developmentTools).toHaveBeenCalledTimes(1);
  });

  it('leaves the session working when what it built throws', async () => {
    const fail = vi.fn(() => {
      throw new Error('panel closed');
    });
    const { session, stream } = fixture({
      developmentTools: () => ({ report: fail, takeScriptedRun: fail }),
    });
    expect(await session.submit('Go')).toBe('success');
    expect(stream).toHaveBeenCalledTimes(1);
    expect(fail).toHaveBeenCalled();
  });

  it.each([undefined, {}])('builds no hook from %j', (tools) => {
    expect(resolveDevelopmentTools({ developmentTools: () => tools })).toEqual({
      devtools: undefined,
      scriptedRuns: undefined,
    });
  });
});

describe('operation failure reporter', () => {
  it('is accepted for the owned transport and ignored for a supplied one', async () => {
    const onOperationFailure = vi.fn();
    const owned = createSession({
      assistantId: 'agent',
      threadId: 'thread',
      apiUrl: 'http://127.0.0.1:1',
      onOperationFailure,
    });
    sessions.push(owned);
    expect(owned.getSnapshot().status).toBe('idle');
    const { session } = fixture({ onOperationFailure });
    expect(await session.submit('Go')).toBe('success');
    expect(onOperationFailure).not.toHaveBeenCalled();
  });

  /** An owned-transport session whose every request the network refuses. */
  async function refusedSubmit(options: Partial<SessionOptions>) {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    try {
      const session = createSession({
        assistantId: 'agent',
        threadId: 'thread',
        apiUrl: 'http://127.0.0.1:1',
        ...options,
      });
      sessions.push(session);
      expect(await session.submit('Go')).toBe('error');
    } finally {
      vi.unstubAllGlobals();
    }
  }

  it('reports through reportOperationFailure, the name a host context uses', async () => {
    const reportOperationFailure = vi.fn();
    await refusedSubmit({ reportOperationFailure });
    expect(reportOperationFailure).toHaveBeenCalledWith('network_blocked');
  });

  it('still reports through the deprecated onOperationFailure', async () => {
    const onOperationFailure = vi.fn();
    // A host context with no reporter spreads `undefined` under the new name.
    await refusedSubmit({
      onOperationFailure,
      reportOperationFailure: undefined,
    });
    expect(onOperationFailure).toHaveBeenCalledWith('network_blocked');
  });

  it('prefers reportOperationFailure when both names are given', async () => {
    const reportOperationFailure = vi.fn();
    const onOperationFailure = vi.fn();
    await refusedSubmit({ reportOperationFailure, onOperationFailure });
    expect(reportOperationFailure).toHaveBeenCalledWith('network_blocked');
    expect(onOperationFailure).not.toHaveBeenCalled();
  });
});
