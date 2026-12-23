import { act, cleanup, render, renderHook } from '@testing-library/react';
import type { AgentSession } from '@threadplane/core';
import {
  createFakeAgentSession,
  type FakeAgentSession,
} from '@threadplane/core/testing';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AgentProvider,
  useAgentSession,
  type AgentSessionFactoryContext,
} from './index';
import { useAgentDevtools } from './debug/index';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Only integration tests compose the actual private native owner.
import { bindingFixture } from '../../ag-ui/src/runtime/testing/binding-fixture';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Only integration tests compose the actual private native owner.
import { createSession } from '../../langgraph/src/runtime/create-session';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Only integration tests compose the actual private native owner.
import type { StreamEvent } from '../../langgraph/src/runtime/transport.types';

type Page = typeof window & { __THREADPLANE_DEVTOOLS_DISABLED__?: unknown };

interface Report {
  v: number;
  agent: string;
  adapter: string;
  seq: number;
  eventType: string;
  wrote: string[];
}

let reports: Report[] = [];
let acks: Record<string, unknown>[] = [];
const onReport = (event: Event) =>
  reports.push((event as CustomEvent<Report>).detail);
const onAck = (event: Event) => acks.push((event as CustomEvent).detail);

beforeEach(() => {
  reports = [];
  acks = [];
  window.addEventListener('threadplane:devtools', onReport);
  window.addEventListener('threadplane:devtools:ack', onAck);
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  window.removeEventListener('threadplane:devtools', onReport);
  window.removeEventListener('threadplane:devtools:ack', onAck);
  delete (window as Page).__THREADPLANE_DEVTOOLS_DISABLED__;
});

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

/** A backend that hands each context to the test and resolves a fake session. */
function backend(connect?: (context: AgentSessionFactoryContext) => void) {
  const contexts: AgentSessionFactoryContext[] = [];
  const fakes: FakeAgentSession[] = [];
  const createSession = async (
    context: AgentSessionFactoryContext
  ): Promise<AgentSession> => {
    contexts.push(context);
    // A dynamic import comes first in an app, so the hook's effect has run.
    await Promise.resolve();
    connect?.(context);
    const fake = createFakeAgentSession();
    fakes.push(fake);
    return fake.session;
  };
  return { createSession, contexts, fakes };
}

function arm(armId: string, adapter: string, run: unknown) {
  window.dispatchEvent(
    new CustomEvent('threadplane:devtools:arm', {
      detail: { v: 1, armId, adapter, runs: [run] },
    })
  );
}

function expectOneStream(expected: { v: number; adapter: string }) {
  expect(reports.length).toBeGreaterThan(0);
  for (const report of reports)
    expect(report).toMatchObject({ ...expected, agent: reports[0].agent });
  expect(reports.map(({ seq }) => seq)).toEqual(
    reports.map((_, index) => index + 1)
  );
}

describe('AgentProvider and the AG-UI DevTools', () => {
  it('hands every session the same developmentTools factory', async () => {
    const { createSession, contexts } = backend();
    const view = render(
      <AgentProvider createSession={createSession} threadId="a" />
    );
    await flush();
    view.rerender(<AgentProvider createSession={createSession} threadId="b" />);
    await flush();
    expect(contexts.map(({ threadId }) => threadId)).toEqual(['a', 'b']);
    expect(contexts[0].developmentTools).toBeTypeOf('function');
    expect(contexts[1].developmentTools).toBe(contexts[0].developmentTools);

    // Another provider has a factory, and so an agent id, of its own.
    render(<AgentProvider createSession={createSession} />);
    await flush();
    expect(contexts[2].developmentTools).toBeTypeOf('function');
    expect(contexts[2].developmentTools).not.toBe(contexts[0].developmentTools);
  });

  it('stays one agent through a development double mount', async () => {
    const { createSession, contexts } = backend((context) =>
      context
        .developmentTools?.({ adapter: 'langgraph' })
        ?.report('values', ['values'])
    );
    render(
      <StrictMode>
        <AgentProvider createSession={createSession} />
      </StrictMode>
    );
    await flush();
    expect(contexts.length).toBeGreaterThan(1);
    expect(reports).toHaveLength(contexts.length);
    expectOneStream({ v: 1, adapter: 'langgraph' });
  });

  it('leaves developmentTools out of the context when the page opted out, and in production', async () => {
    (window as Page).__THREADPLANE_DEVTOOLS_DISABLED__ = true;
    const { createSession, contexts } = backend();
    render(<AgentProvider createSession={createSession} />);
    await flush();
    delete (window as Page).__THREADPLANE_DEVTOOLS_DISABLED__;
    vi.stubEnv('NODE_ENV', 'production');
    render(<AgentProvider createSession={createSession} />);
    await flush();
    expect(contexts).toHaveLength(2);
    for (const context of contexts)
      expect('developmentTools' in context).toBe(false);
  });

  it('provides the session without developmentTools when building it throws', async () => {
    const original = Object.getOwnPropertyDescriptor(
      globalThis,
      'CustomEvent'
    ) as PropertyDescriptor;
    const read = vi.fn(() => {
      throw new Error('blocked');
    });
    const { createSession, contexts, fakes } = backend();
    Object.defineProperty(globalThis, 'CustomEvent', {
      configurable: true,
      get: read,
    });
    let result: { current: AgentSession };
    try {
      ({ result } = renderHook(() => useAgentSession(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <AgentProvider createSession={createSession}>
            {children}
          </AgentProvider>
        ),
      }));
    } finally {
      Object.defineProperty(globalThis, 'CustomEvent', original);
    }
    await flush();
    expect(read).toHaveBeenCalled();
    expect('developmentTools' in contexts[0]).toBe(false);
    expect(fakes).toHaveLength(1);
    await act(async () => {
      await expect(result.current.submit({ message: 'Hello' })).resolves.toBe(
        'success'
      );
    });
  });
});

function HookReports({ adapter }: { adapter: 'langgraph' | 'ag-ui' }) {
  useAgentDevtools(useAgentSession(), { adapter });
  return null;
}

/** The provider's session, with the deprecated hook reading it too. */
async function mount(
  createSession: (context: AgentSessionFactoryContext) => Promise<AgentSession>,
  adapter: 'langgraph' | 'ag-ui'
) {
  let session!: AgentSession;
  function Capture() {
    session = useAgentSession();
    return null;
  }
  render(
    <AgentProvider createSession={createSession}>
      <HookReports adapter={adapter} />
      <Capture />
    </AgentProvider>
  );
  await flush();
  return session;
}

describe('useAgentDevtools on a provider-built session', () => {
  const submit = (session: AgentSession) =>
    act(async () => {
      await session.submit({ message: 'Hello' });
    });

  it('adds nothing once the backend connected its own reports', async () => {
    const session = await mount(
      backend((context) => context.developmentTools?.({ adapter: 'langgraph' }))
        .createSession,
      'langgraph'
    );
    await submit(session);
    expect(session.getSnapshot().messages.length).toBeGreaterThan(0);
    expect(reports).toEqual([]);
  });

  it('still reports when the factory picks fields and leaves developmentTools out', async () => {
    const { createSession, contexts } = backend();
    const session = await mount(createSession, 'langgraph');
    expect(contexts[0].developmentTools).toBeTypeOf('function');
    await submit(session);
    expectOneStream({ v: 1, adapter: 'langgraph' });
    expect(reports.flatMap(({ wrote }) => wrote)).toContain('messages');
  });

  it('still reports when DevTools does not know the backend', async () => {
    const session = await mount(
      backend((context) => context.developmentTools?.({ adapter: 'other' }))
        .createSession,
      'langgraph'
    );
    await submit(session);
    expectOneStream({ v: 1, adapter: 'langgraph' });
  });
});

describe('AgentProvider over real sessions and the AG-UI DevTools', () => {
  it('reports an AG-UI session once and runs the scripted run it armed', async () => {
    let fixture!: ReturnType<typeof bindingFixture>;
    const session = await mount(async (context) => {
      fixture = bindingFixture({
        ...context,
        threadId: context.threadId ?? undefined,
      });
      return fixture.session;
    }, 'ag-ui');
    arm('ag-1', 'ag-ui', {
      events: [
        { type: 'RUN_STARTED', threadId: 'x', runId: 'x' },
        { type: 'TEXT_MESSAGE_START', messageId: 's', role: 'assistant' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 's', delta: 'Scripted' },
        { type: 'TEXT_MESSAGE_END', messageId: 's' },
        { type: 'RUN_FINISHED', threadId: 'x', runId: 'x' },
      ],
    });
    expect(acks).toEqual([{ v: 1, armId: 'ag-1', state: 'armed' }]);
    await act(async () => {
      expect(await session.submit({ message: 'Hello' })).toBe('success');
    });
    expect(session.getSnapshot().messages.at(-1)?.content).toBe('Scripted');
    expect(acks.at(-1)).toEqual({
      v: 1,
      armId: 'ag-1',
      state: 'consumed',
      run: 0,
    });
    expect(fixture.exchanges).toHaveLength(0);

    // The run is taken once: the next submit is a request again.
    await act(async () => {
      const outcome = session.submit({ message: 'Again' });
      const exchange = await fixture.started();
      exchange.emit({
        type: 'RUN_FINISHED',
        threadId: exchange.body.threadId,
        runId: exchange.body.runId,
      });
      exchange.end();
      expect(await outcome).toBe('success');
    });
    expectOneStream({ v: 2, adapter: 'ag-ui' });
    expect(reports.flatMap(({ wrote }) => wrote)).toEqual(
      expect.arrayContaining(['status', 'messages'])
    );
  });

  it('reports a LangGraph session once and runs the scripted run it armed', async () => {
    let requests = 0;
    const session = await mount(
      async (context) =>
        createSession({
          ...context,
          assistantId: 'agent',
          threadId: 'thread-a',
          transport: {
            async *stream(): AsyncGenerator<StreamEvent> {
              requests += 1;
              yield {
                type: 'values',
                data: {
                  messages: [{ type: 'ai', id: 'answer', content: 'Hi there' }],
                },
              };
            },
          },
        }),
      'langgraph'
    );
    arm('lg-1', 'langgraph', {
      frames: [
        {
          event: 'values',
          data: { messages: [{ type: 'ai', id: 's', content: 'Scripted' }] },
        },
      ],
    });
    expect(acks).toEqual([{ v: 1, armId: 'lg-1', state: 'armed' }]);
    await act(async () => {
      expect(await session.submit({ message: 'Hello' })).toBe('success');
    });
    expect(session.getSnapshot().messages.at(-1)?.content).toBe('Scripted');
    expect(acks.at(-1)).toEqual({
      v: 1,
      armId: 'lg-1',
      state: 'consumed',
      run: 0,
    });
    expect(requests).toBe(0);

    // The run is taken once: the next submit is a request again.
    await act(async () => {
      expect(await session.submit({ message: 'Again' })).toBe('success');
    });
    expect(requests).toBe(1);
    expect(session.getSnapshot().messages.at(-1)?.content).toBe('Hi there');
    expectOneStream({ v: 1, adapter: 'langgraph' });
    expect(reports.flatMap(({ wrote }) => wrote)).toEqual(
      expect.arrayContaining(['status', 'messages', 'values'])
    );
  });
});
