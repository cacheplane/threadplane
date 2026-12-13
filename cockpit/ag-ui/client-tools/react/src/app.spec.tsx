import type { ReactElement } from 'react';
import { createSession } from '@threadplane/ag-ui';
import type { RunAgentInput } from '@ag-ui/client';
import type { AgentSnapshot } from '@threadplane/core';
import { createClientToolsApplication } from './application';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  act,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ClientToolsDemo } from './app';
import { createBookingTools, type BookingTools } from './booking';
import type { ClientToolsApplicationSnapshot } from './application';
const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('./connection', () => ({ createConnectedApplication: mocks.create }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const delivery = { generation: 'r', phase: 'complete', outcome: 'success' } as const;
/** One assistant message `a` that requested call `c`. */
function transcript(call: AgentSnapshot['toolCalls'][number]): Partial<AgentSnapshot> {
  return {
    messages: [
      { id: 'u', role: 'user', content: 'Hello', delivery },
      { id: 'a', role: 'assistant', content: '', delivery, toolCallIds: [call.id] },
    ],
    toolCalls: [call],
  };
}
function fixture(
  update: Partial<ClientToolsApplicationSnapshot> = {},
  view: Partial<AgentSnapshot> = {}
) {
  let snapshot: ClientToolsApplicationSnapshot = Object.freeze({
    threadId: null,
    native: undefined,
    views: [],
    busy: false,
    canSubmit: true,
    activity: 'idle',
    outcome: null,
    error: null,
    viewGeneration: 0,
    ...update,
  });
  // Chat's core view: run status follows the application's busy flag.
  let agentSnapshot = {
    status: snapshot.busy ? 'running' : 'idle',
    messages: [],
    toolCalls: [],
    ...view,
  } as AgentSnapshot;
  const tools = createBookingTools();
  const listeners = new Set<() => void>();
  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    return () => {
      listeners.delete(notify);
    };
  };
  const app = {
    getSnapshot: () => snapshot,
    subscribe,
    submit: vi.fn(),
    stop: vi.fn(),
    newConversation: vi.fn(),
    clientTools: tools,
    dispose: vi.fn(),
    agent: {
      getSnapshot: () => agentSnapshot,
      subscribe,
      submit: vi.fn(async () => 'success' as const),
      edit: vi.fn<(id: string, text: string) => Promise<'success'>>(
        async () => 'success'
      ),
      stop: vi.fn(async () => {
        app.stop();
      }),
      dispose: vi.fn(async () => undefined),
    },
  };
  mocks.create.mockReturnValue(app);
  const ready = vi.fn();
  const result = render(
    <ClientToolsDemo
      connection={{ url: 'PRIVATE_ENDPOINT', label: 'Shared runtime' }}
      onReady={ready}
    />
  );
  return {
    app,
    ready,
    result,
    update(
      value: Partial<ClientToolsApplicationSnapshot>,
      next: Partial<AgentSnapshot> = {}
    ) {
      act(() => {
        snapshot = Object.freeze({ ...snapshot, ...value });
        agentSnapshot = {
          ...agentSnapshot,
          status: snapshot.busy ? 'running' : 'idle',
          ...next,
        } as AgentSnapshot;
        for (const notify of [...listeners]) notify();
      });
    },
  };
}
it('mount and readiness are inert and each of the six presets sends its prompt', () => {
  const f = fixture();
  expect(f.ready).toHaveBeenCalledOnce();
  expect(f.app.submit).not.toHaveBeenCalled();
  expect(screen.queryByText('PRIVATE_ENDPOINT')).toBeNull();
  const presets = screen.getByRole('group', { name: 'Example prompts' });
  expect(presets.querySelectorAll('button')).toHaveLength(6);
  fireEvent.click(screen.getByRole('button', { name: 'Plan a trip' }));
  expect(f.app.submit).toHaveBeenCalledWith(
    'Plan a trip to Portland: check the weather, then book it.'
  );
  f.update({ canSubmit: false });
  expect(
    (screen.getByRole('button', { name: 'Plan a trip' }) as HTMLButtonElement)
      .disabled
  ).toBe(true);
});
it('a sent message offers Edit, which sends the new text through the session', () => {
  const f = fixture(
    {},
    {
      messages: [
        { id: 'u', role: 'user', content: 'Hello', delivery },
        { id: 'a', role: 'assistant', content: 'Answer', delivery },
      ],
    }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Edit message' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Message text' }), {
    target: { value: 'Hello again' },
  });
  const editor = screen
    .getByRole('textbox', { name: 'Message text' })
    .closest('.tp-message-editor') as HTMLElement;
  fireEvent.click(within(editor).getByRole('button', { name: 'Send' }));
  expect(f.app.agent.edit).toHaveBeenCalledExactlyOnceWith('u', 'Hello again');
  expect(f.app.agent.submit).not.toHaveBeenCalled();
});
it('blocked input keeps Edit visible but disabled until a new conversation', () => {
  const messages: AgentSnapshot['messages'] = [
    { id: 'u', role: 'user', content: 'Hello', delivery },
    { id: 'a', role: 'assistant', content: 'Answer', delivery },
  ];
  const f = fixture({}, { messages });
  const edit = () =>
    screen.getByRole('button', { name: 'Edit message' }) as HTMLButtonElement;
  expect(edit().disabled).toBe(false);
  f.update(
    { canSubmit: false },
    { inputBlocked: { reason: 'new-conversation-required' } }
  );
  expect(screen.getByText('Start a new conversation to continue.')).toBeTruthy();
  expect(edit().disabled).toBe(true);
  fireEvent.click(edit());
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
  expect(f.app.agent.edit).not.toHaveBeenCalled();
  f.update({ canSubmit: true }, { inputBlocked: undefined });
  expect(edit().disabled).toBe(false);
});
it('unmount revokes application lifetime', () => {
  const f = fixture();
  f.result.unmount();
  expect(f.app.dispose).toHaveBeenCalledOnce();
});
it('renders native text literally and local evidence under its call', () => {
  const text = '<img src=x onerror=alert(1)> **literal**';
  fixture(
    {
      views: [
        {
          id: 'a',
          text: { id: 'a', role: 'assistant', content: text },
          tools: [
            {
              id: 'c',
              name: 'weather_snapshot',
              argumentsText: text,
              sourceRunId: 'r',
              weather: {
                location: text,
                conditions: text,
                temperatureF: 68,
                humidity: 55,
                windMph: 8,
              },
              local: {
                name: 'weather_snapshot',
                callId: 'c',
                assistantMessageId: 'a',
                sourceRunId: 'r',
                rawArguments: text,
                status: 'complete',
                delivery: 'unsent',
                provenance: 'local',
              },
            },
          ],
        },
      ],
    },
    transcript({
      id: 'c',
      name: 'weather_snapshot',
      args: text,
      status: 'complete',
      result: { displayed: true },
    })
  );
  expect(document.querySelector('img')).toBeNull();
  expect(
    document.querySelector('[data-native-call="c"]')?.textContent
  ).toContain('Local execution: complete');
  expect(screen.getByText('Delivery: unsent')).toBeTruthy();
  expect(screen.getByText('Simulated weather')).toBeTruthy();
});
/** Starts the booking question the way a session calls its tool. */
const ask = (tools: BookingTools, context: { signal: AbortSignal }) =>
  Promise.resolve(tools.tools.confirm_booking.handler({ summary: 'Fictional table' }, context));
const running = transcript({
  id: 'c',
  name: 'confirm_booking',
  args: { summary: 'Fictional table' },
  status: 'running',
});
it('a waiting booking shows its card below the call, answers the tool and records the answer', async () => {
  const f = fixture({ busy: true, canSubmit: false }, running);
  expect(screen.queryByRole('button', { name: 'Confirm booking' })).toBeNull();
  let result!: Promise<{ confirmed: boolean }>;
  act(() => {
    result = ask(f.app.clientTools,
      { signal: new AbortController().signal }
    );
  });
  expect(screen.getByText('Fictional table')).toBeTruthy();
  expect(screen.getByText('Waiting for your fictional booking decision…')).toBeTruthy();
  expect(
    screen
      .getByRole('textbox', { name: 'Message' })
      .getAttribute('placeholder')
  ).toBe('Answer the booking to continue');
  fireEvent.click(screen.getByRole('button', { name: "Don't book" }));
  expect(await result).toEqual({ confirmed: false });
  expect(screen.getByText('Declined: Booking')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Confirm booking' })).toBeNull();
});
it('an answered booking record leaves with the turn an edit replaces', async () => {
  const f = fixture({ busy: true, canSubmit: false }, running);
  let result!: Promise<{ confirmed: boolean }>;
  act(() => {
    result = ask(f.app.clientTools, { signal: new AbortController().signal });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
  expect(await result).toEqual({ confirmed: true });
  // The record follows the assistant message `a` that asked.
  expect(screen.getByText('Approved: Booking')).toBeTruthy();
  // A later turn leaves the record where it is.
  f.update(
    { busy: false, canSubmit: true },
    {
      messages: [
        ...(running.messages ?? []),
        { id: 'u2', role: 'user', content: 'Next', delivery },
        { id: 'a2', role: 'assistant', content: 'Later answer', delivery },
      ],
    }
  );
  expect(screen.getByText('Approved: Booking')).toBeTruthy();
  // An edit of the first message replaces the turn: `a` is gone, and so is its record.
  f.update(
    {},
    {
      messages: [
        { id: 'u3', role: 'user', content: 'Edited', delivery },
        { id: 'a3', role: 'assistant', content: 'New answer', delivery },
      ],
      toolCalls: [],
    }
  );
  expect(screen.getByText('New answer')).toBeTruthy();
  expect(screen.queryByText(/^(Approved|Declined): Booking$/)).toBeNull();
});
it('a stopped booking clears the card and leaves no record', async () => {
  const f = fixture({ busy: true, canSubmit: false }, running);
  const abort = new AbortController();
  let result!: Promise<{ confirmed: boolean }>;
  act(() => {
    result = ask(f.app.clientTools,
      abort
    );
  });
  const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeTruthy();
  act(() => abort.abort());
  await rejected;
  expect(screen.queryByRole('button', { name: 'Confirm booking' })).toBeNull();
  expect(screen.queryByText(/^(Approved|Declined): Booking$/)).toBeNull();
});
it('busy input exposes Stop and prevents New, while blocked idle asks for explicit New', () => {
  const f = fixture({ busy: true, canSubmit: false });
  expect(
    (
      screen.getByRole('button', {
        name: 'New conversation',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
  expect(f.app.stop).toHaveBeenCalledOnce();
  f.update({
    busy: false,
    error: 'Start a new conversation.',
    outcome: 'interrupted',
  });
  expect(screen.getByRole('alert').textContent).toBe(
    'Start a new conversation.'
  );
});

it('actual owned pending booking loses all authority on React unmount without native continuation (synthetic SDK seam)', async () => {
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  let body: RunAgentInput | undefined;
  const fetch = vi.fn(
    async (_url: string | URL | Request, init?: RequestInit) => {
      body = JSON.parse(String(init?.body)) as RunAgentInput;
      return new Response(
        new ReadableStream<Uint8Array>({
          start(value) {
            stream = value;
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } }
      );
    }
  );
  const app = createClientToolsApplication({
    sessionFactory(threadId, tools) {
      return createSession(
        { threadId, url: 'http://synthetic.invalid/unmount', fetch },
        tools
      );
    },
  });
  mocks.create.mockReturnValue(app);
  const rendered = render(
    <ClientToolsDemo
      connection={{ url: 'PRIVATE_ENDPOINT', label: 'Developer runtime' }}
      onReady={() => undefined}
    />
  );
  expect(fetch).not.toHaveBeenCalled();
  let done = Promise.resolve();
  act(() => {
    done = app.submit('Fictional booking');
  });
  await waitFor(() => expect(body).toBeDefined());
  if (!body) throw new Error('Missing synthetic request');
  for (const event of [
    { type: 'RUN_STARTED', threadId: body.threadId, runId: body.runId },
    {
      type: 'MESSAGES_SNAPSHOT',
      messages: [
        ...body.messages,
        {
          id: 'unmount-assistant',
          role: 'assistant',
          toolCalls: [
            {
              id: 'unmount-call',
              type: 'function',
              function: {
                name: 'confirm_booking',
                arguments: '{"summary":"Fictional only"}',
              },
            },
          ],
        },
      ],
    },
    { type: 'RUN_FINISHED', threadId: body.threadId, runId: body.runId },
  ])
    stream.enqueue(
      new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`)
    );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeTruthy()
  );
  const card = app.clientTools.render({
    id: 'unmount-call',
    name: 'confirm_booking',
    args: { summary: 'Fictional only' },
    status: 'running',
  }) as ReactElement<{ answer(result: { confirmed: boolean }): boolean }>;
  rendered.unmount();
  await done;
  expect(card.props.answer({ confirmed: true })).toBe(false);
  expect(app.clientTools.getSnapshot()).toEqual([]);
  expect(fetch).toHaveBeenCalledOnce();
});
