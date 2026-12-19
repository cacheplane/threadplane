import { act } from 'react';
import { afterEach, beforeAll, afterAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { createConnectedApplication } from './connection';
import type { ToolCallsSnapshot } from './application';
vi.mock('./connection', () => ({ createConnectedApplication: vi.fn() }));
import { ToolCallsDemo, renderMessage } from './app';
import { createMessageContent } from '@threadplane/content/messages';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Shared authored presentation for these examples.
import * as presentation from '../../../../shared/tool-presentation';
const actEnvironment = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean;
};
let previousActEnvironment: boolean | undefined;
beforeAll(() => {
  previousActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT;
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
});
afterAll(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});
it('renders text and Markdown without empty tool-call labels or raw tool results', () => {
  const content = createMessageContent();
  const rows = content.project({
    status: 'idle',
    toolCalls: [],
    messages: [
      { id: 'u', role: 'user' as const, content: 'Book UA123.' },
      {
        id: 'calling',
        role: 'assistant' as const,
        content: '',
        toolCallIds: ['booking'],
      },
      {
        id: 'result',
        role: 'tool' as const,
        content: 'Private tool result',
        toolCallId: 'booking',
      },
      {
        id: 'answer',
        role: 'assistant' as const,
        content: '```text\nBooked\n```',
      },
    ].map((message) => ({
      ...message,
      delivery: {
        generation: message.id,
        phase: 'complete',
        outcome: 'success',
      },
    })),
  });
  try {
    const view = render(
      <>
        {rows.map((row) => (
          <div key={row.id}>{renderMessage(row)}</div>
        ))}
      </>
    );
    expect(view.getAllByRole('article')).toHaveLength(2);
    expect(view.container.querySelector('pre code')?.textContent).toBe(
      'Booked'
    );
    expect(view.queryByText('Private tool result')).toBeNull();
  } finally {
    content.dispose();
  }
});
function composition() {
  let state: ToolCallsSnapshot = {
    threadId: null,
    rows: [],
    activity: 'idle',
    busy: false,
    canSubmit: true,
    outcome: null,
    observations: new Map(),
    error: null,
    viewGeneration: 0,
  };
  const listeners = new Set<() => void>();
  const update = (patch: Partial<ToolCallsSnapshot>, notify = true) => {
    state = { ...state, ...patch };
    if (notify) for (const listener of listeners) listener();
  };
  const app = {
    getSnapshot: () => state,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    submit: vi.fn<(text: string) => Promise<void>>(async () => {
      update({ busy: true, canSubmit: false, activity: 'running' });
    }),
    stop: vi.fn(async () => undefined),
    newConversation: vi.fn(async () => {
      update({
        busy: true,
        canSubmit: false,
        observations: new Map(),
        activity: 'replacing',
      });
    }),
    dispose: vi.fn(async () => undefined),
  };
  vi.mocked(createConnectedApplication).mockReturnValue(app);
  const view = render(
    <ToolCallsDemo
      connection={{ apiUrl: 'http://authored.invalid', headers: {} }}
      onReady={() => undefined}
    />
  );
  const box = () =>
    view.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
  return { app, update, view, box };
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it('seeds a read-only demo draft without creating or submitting a conversation', () => {
  const h = composition();
  expect(
    h.view.getByRole('status', { name: 'Conversation status' }).textContent
  ).toBe('Ready.');
  fireEvent.click(h.view.getByRole('button', { name: 'Flight UA123' }));
  expect(h.box().value).toBe("What's the status of UA123?");
  expect(h.app.submit).not.toHaveBeenCalled();
  expect(h.view.getByText('Read-only demo data.').closest('dialog')).toBeNull();
  fireEvent.keyDown(h.box(), { key: 'Enter' });
  expect(h.app.submit).toHaveBeenCalledExactlyOnceWith(
    "What's the status of UA123?"
  );
  expect(h.box().value).toBe('');
});
it('updates the open inspector with literal results without resetting the draft', () => {
  const h = composition();
  const call = { id: 'ua', name: 'lookup_flight', argumentsText: '{"flight":"UA123"}' };
  const panel = h.view.getByRole('complementary', { name: 'Tool calls' });
  fireEvent.change(h.box(), { target: { value: 'Next flight' } });
  act(() => h.update({ observations: new Map([['message', [call]]]) }));
  const details = panel.querySelector('details');
  if (!details) throw new Error('Missing tool disclosure');
  details.open = true;
  expect(details.textContent).toContain(call.argumentsText);
  expect(details.textContent).toContain('No result observed.');
  const resultText = '<button>example</button>';
  act(() => h.update({
    observations: new Map([['message', [{ ...call, resultText }]]]),
  }));
  expect(panel.querySelector('details')).toBe(details);
  expect(details.open).toBe(true);
  expect(details.textContent).toContain(resultText);
  expect(details.querySelector('button')).toBeNull();
  expect(h.box().value).toBe('Next flight');
});
it('preserves the draft when the owner rejects submit and keeps Stop available during confirmation', () => {
  const h = composition();
  fireEvent.change(h.box(), { target: { value: 'Keep me' } });
  h.update({ canSubmit: false }, false);
  fireEvent.keyDown(h.box(), { key: 'Enter' });
  expect(h.box().value).toBe('Keep me');
  expect(h.app.submit).not.toHaveBeenCalled();
  act(() => h.update({ busy: true, activity: 'confirming' }));
  fireEvent.click(h.view.getByRole('button', { name: 'Stop' }));
  expect(h.app.stop).toHaveBeenCalledOnce();
});
it('distinguishes the conversation status from the polite tool progress announcement', () => {
  const h = composition();
  const content = createMessageContent();
  const rows = content.project({
    status: 'running',
    toolCalls: [],
    messages: [
      {
        id: 'request',
        role: 'assistant',
        content: '',
        toolCallIds: ['lookup'],
        delivery: { generation: 'request', phase: 'streaming' },
      },
    ],
  });
  try {
    act(() =>
      h.update({
        rows,
        busy: true,
        activity: 'running',
        observations: new Map([
          [
            'request',
            [
              {
                id: 'lookup',
                name: 'lookup_flight',
                argumentsText: '{}',
                phase: 'pending',
              },
            ],
          ],
        ]),
      })
    );
    const status = h.view.getByRole('status', { name: 'Conversation status' });
    expect(status.textContent).toBe('Receiving response…');
    const progress = h.view.getByRole('status', { name: '' });
    expect(progress).not.toBe(status);
    expect(progress.getAttribute('aria-live')).toBe('polite');
    expect(progress.textContent).toBe('Flight information activity. 1 pending.');
    expect(progress.classList.contains('tp-tool-activity__status')).toBe(true);
    expect(progress.closest('details')).toBeNull();
  } finally {
    content.dispose();
  }
});
it('clears the old draft on New and preserves newer typing through local cleanup', () => {
  const h = composition();
  fireEvent.change(h.box(), { target: { value: 'Old draft' } });
  fireEvent.click(h.view.getByRole('button', { name: 'New conversation' }));
  expect(h.box().value).toBe('');
  fireEvent.change(h.box(), { target: { value: 'Newer draft' } });
  act(() =>
    h.update({
      busy: false,
      canSubmit: true,
      activity: 'idle',
      viewGeneration: 1,
    })
  );
  expect(h.box().value).toBe('Newer draft');
  expect(h.app.newConversation).toHaveBeenCalledOnce();
});

it('renders observed argument and result text literally on the requesting row', () => {
  const content = createMessageContent();
  const row = content.project({
    status: 'idle',
    toolCalls: [],
    messages: [
      {
        id: 'call',
        role: 'assistant',
        content: '',
        toolCallIds: ['lookup'],
        delivery: { generation: 'call', phase: 'complete', outcome: 'success' },
      },
    ],
  })[0];
  try {
    const view = render(
      renderMessage(row, [
        {
          id: 'lookup',
          name: 'lookup_flight',
          argumentsText: '{"flight_number":"<b>UA123</b>"}',
          resultText: '<button>observed</button>',
        },
      ])
    );
    expect(view.container.querySelector('.tp-tool-activity')!).toBeTruthy();
    expect(view.getByText('<button>observed</button>')).toBeTruthy();
    expect(view.queryByRole('button', { name: 'observed' })).toBeNull();
    expect(view.getAllByRole('article')).toHaveLength(1);
  } finally {
    content.dispose();
  }
});
it('labels pending observed calls without claiming execution succeeded', () => {
  const content = createMessageContent();
  const row = content.project({
    status: 'running',
    toolCalls: [],
    messages: [
      {
        id: 'call',
        role: 'assistant',
        content: '',
        toolCallIds: ['lookup'],
        delivery: { generation: 'run', phase: 'streaming' },
      },
    ],
  })[0];
  try {
    const view = render(
      renderMessage(row, [
        { id: 'lookup', name: 'lookup_flight', argumentsText: '{}' },
      ])
    );
    expect(view.container.querySelector('.tp-tool-activity')!).toBeTruthy();
    expect(view.queryByText('Result')).toBeNull();
  } finally {
    content.dispose();
  }
});

const flight = {
  flight_number: 'UA123',
  status: 'on_time',
  gate: 'B14',
  from: 'LAX',
  to: 'JFK',
};
function outcome(
  name: string,
  result: unknown,
  phase: string | undefined = 'complete'
) {
  const helper = (
    presentation as unknown as {
      exampleToolOutcome?: (activity: {
        name: string;
        phase?: string;
        resultText?: string;
      }) => { status?: string; text: string } | undefined;
    }
  ).exampleToolOutcome;
  expect(typeof helper).toBe('function');
  return helper!({
    name,
    phase,
    resultText: typeof result === 'string' ? result : JSON.stringify(result),
  });
}
it('summarizes confirmed aviation results with authored fields and no fabricated sources', () => {
  expect(outcome('lookup_flight', flight)).toEqual({
    text: 'UA123: on time · Gate B14',
  });
  expect(outcome('lookup_flight', { ...flight, status: 'delayed' })?.text).toBe(
    'UA123: delayed · Gate B14'
  );
  expect(
    outcome('lookup_flight', { ...flight, status: 'cancelled' })?.text
  ).toBe('UA123: cancelled · Gate B14');
  expect(
    outcome('get_airport_info', {
      code: 'LAX',
      name: 'Los Angeles International',
    })
  ).toEqual({ text: 'LAX: Los Angeles International' });
  expect(
    outcome('find_routes', { from: 'LAX', to: 'JFK', flights: [flight] })
  ).toEqual({ text: '1 flight from LAX to JFK' });
  expect(
    outcome('find_routes', {
      from: 'LAX',
      to: 'JFK',
      flights: [flight, { ...flight, flight_number: 'AA202' }],
    })
  ).toEqual({ text: '2 flights from LAX to JFK' });
  expect(
    outcome('find_routes', { from: 'LAX', to: 'JFK', flights: [] })
  ).toEqual({ text: '0 flights from LAX to JFK' });
});
it('does not summarize pending, unknown, error or malformed aviation observations', () => {
  for (const phase of [
    'pending',
    'running',
    'error',
    'waiting',
    'aborted',
    undefined,
  ])
    expect(
      outcome('lookup_flight', flight, phase === undefined ? '' : phase)
    ).toBeUndefined();
  for (const result of [
    '{',
    null,
    [],
    { error: 'Flight not found', ...flight },
    { ...flight, status: 'boarding' },
    { ...flight, gate: 3 },
    { ...flight, flight_number: '' },
  ])
    expect(outcome('lookup_flight', result)).toBeUndefined();
  expect(
    outcome('get_airport_info', { code: 'bad', name: 'Airport' })
  ).toBeUndefined();
  expect(
    outcome('find_routes', { from: 'LAX', to: 'JFK', flights: [{}] })
  ).toBeUndefined();
  expect(
    outcome('find_routes', {
      from: 'LAX',
      to: 'JFK',
      flights: [{ ...flight, from: 'BOS' }],
    })
  ).toBeUndefined();
  expect(outcome('other_tool', flight)).toBeUndefined();
});
it('declares only the lookup tools\' whole-result error shape as a failed call', () => {
  expect(
    outcome('lookup_flight', { error: 'Flight UA999 not found in dataset' })
  ).toEqual({ status: 'failed', text: 'Flight UA999 not found in dataset' });
  expect(
    outcome('get_airport_info', {
      error: "Airport XXX not in dataset. Available: ['JFK', 'LAX']",
    })
  ).toEqual({ status: 'failed', text: 'Airport XXX not in dataset' });
  for (const result of [
    { error: '' },
    { error: '   ' },
    { error: 404 },
    { error: null },
    { error: 'x'.repeat(301) },
    { error: 'Flight not found', retry: true },
    false,
    0,
    '',
  ])
    expect(outcome('lookup_flight', result)).toBeUndefined();
  expect(outcome('find_routes', { error: 'No routes' })).toBeUndefined();
  expect(outcome('other_tool', { error: 'Nope' })).toBeUndefined();
  expect(
    outcome('lookup_flight', { error: 'Flight UA999 not found' }, 'running')
  ).toBeUndefined();
});
it('shows a declared lookup failure as a failed call and keeps the literal result', () => {
  const content = createMessageContent();
  const row = content.project({
    status: 'idle',
    toolCalls: [],
    messages: [
      {
        id: 'call',
        role: 'assistant',
        content: '',
        toolCallIds: ['lookup'],
        delivery: { generation: 'call', phase: 'complete', outcome: 'success' },
      },
    ],
  })[0];
  try {
    const resultText = JSON.stringify({
      error: 'Flight UA999 not found in dataset',
    });
    const view = render(
      renderMessage(row, [
        {
          id: 'lookup',
          name: 'lookup_flight',
          argumentsText: '{"flight_number":"UA999"}',
          phase: 'complete',
          resultText,
        },
      ])
    );
    // The group-level alert stays visible while the call row is collapsed.
    expect(
      view.container.querySelector('section > .tp-tool-activity__error')
        ?.textContent
    ).toBe('Flight UA999 not found in dataset');
    expect(view.container.textContent).toContain('Failed');
    expect(view.container.textContent).not.toContain('Complete');
    expect(view.container.textContent).toContain(resultText);
  } finally {
    content.dispose();
  }
});
it('shows a confirmed flight outcome once above the technical disclosure', () => {
  const content = createMessageContent();
  const row = content.project({
    status: 'idle',
    toolCalls: [],
    messages: [
      {
        id: 'call',
        role: 'assistant',
        content: '',
        toolCallIds: ['lookup'],
        delivery: { generation: 'call', phase: 'complete', outcome: 'success' },
      },
    ],
  })[0];
  try {
    const view = render(
      renderMessage(row, [
        {
          id: 'lookup',
          name: 'lookup_flight',
          argumentsText: '{}',
          phase: 'complete',
          resultText: JSON.stringify(flight),
        },
      ])
    );
    expect(view.getAllByText('UA123: on time · Gate B14')).toHaveLength(1);
    expect(
      view
        .getByText('UA123: on time · Gate B14')
        .closest('.tp-tool-activity__details')
    ).toBeNull();
  } finally {
    content.dispose();
  }
});
