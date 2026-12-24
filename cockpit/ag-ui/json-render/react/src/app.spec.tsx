import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DashboardDemo } from './app';
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  snapshot: undefined as unknown,
}));
vi.mock('./connection', () => ({ createConnectedApplication: mocks.create }));
vi.mock('@threadplane/react', () => ({ useAgent: () => mocks.snapshot }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function fixture(update = {}) {
  mocks.snapshot = {
    native: undefined,
    projection: null,
    surfaces: [],
    busy: false,
    canSubmit: true,
    activity: 'idle',
    outcome: null,
    error: null,
    viewGeneration: 0,
    ...update,
  };
  const application = {
    getSnapshot: () => mocks.snapshot,
    submit: vi.fn(),
    edit: vi.fn(async () => true),
    newConversation: vi.fn(),
    stop: vi.fn(),
    dispose: vi.fn(),
  };
  mocks.create.mockReturnValue(application);
  const ready = vi.fn();
  const rendered = render(
    <DashboardDemo
      connection={{ url: 'PRIVATE_ENDPOINT', label: 'Shared runtime' }}
      onReady={ready}
    />
  );
  return { application, ready, rendered };
}
it('starts lazily with native input and a nonsensitive connection label', () => {
  const { application, ready } = fixture();
  expect(ready).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('status', { name: 'Conversation status' }).textContent).toBe('Ready.');
  expect(
    screen.getByRole('region', { name: 'Runtime connection', hidden: true }).textContent
  ).toContain('Shared runtime');
  expect(screen.queryByText('PRIVATE_ENDPOINT')).toBeNull();
  expect(application.submit).not.toHaveBeenCalled();
});
it('keeps a keyboard-reachable conversation and composer instructions', () => {
  fixture();
  expect(screen.getByRole('region', { name: 'Conversation' }).tabIndex).toBe(0);
  expect(
    screen
      .getByRole('textbox', { name: 'Message' })
      .getAttribute('aria-describedby')
  ).toBeTruthy();
});
it('keeps literal native text, accepted layout and tool observations at their assistant owner', () => {
  const spec = {
    root: 'card',
    elements: {
      card: {
        type: 'stat_card',
        props: { label: 'On time', value: { $state: '/on_time/value' } },
      },
    },
  };
  const content = '<img src=x onerror=alert(1)> **literal**';
  fixture({
    native: {
      transcript: [
        { id: 'human', role: 'user', content },
        {
          id: 'owner',
          role: 'assistant',
          content: JSON.stringify(spec),
          toolCalls: [
            {
              id: 'render-call',
              type: 'function',
              function: {
                name: 'render_spec',
                arguments: JSON.stringify(spec),
              },
            },
          ],
        },
        {
          id: 'render-call',
          role: 'tool',
          toolCallId: 'render-call',
          content: 'rendered',
        },
        { id: 'answer', role: 'assistant', content: 'Ready.' },
      ],
    },
    projection: {
      ownerId: 'owner',
      spec,
      state: { on_time: { value: '84.2%', delta: null } },
    },
    surfaces: [{ ownerId: 'owner', spec }],
  });
  const conversation = screen.getByRole('region', { name: 'Conversation' });
  expect(within(conversation).getByText(content)).toBeTruthy();
  expect(conversation.querySelector('img')).toBeNull();
  const owner = conversation.querySelector(
    '[data-dashboard-message="owner"]'
  ) as HTMLElement;
  expect(within(owner).getByText('84.2%')).toBeTruthy();
  expect(owner.querySelector('.tp-tool-activity')).toBeTruthy();
  expect(
    owner.querySelector('.tp-tool-activity details')?.hasAttribute('open')
  ).toBe(false);
  expect(
    within(owner).getByText('Layout source').closest('details')?.open
  ).toBe(false);
  expect(
    conversation.querySelectorAll('[data-dashboard-message]')
  ).toHaveLength(4);
  expect(
    conversation.querySelectorAll('[data-dashboard-spec-owner]')
  ).toHaveLength(1);
});
it('keeps assistant prose visible when an accepted render call returns its spec as tool data', () => {
  const spec = {
    root: 'card',
    elements: {
      card: { type: 'stat_card', props: { label: 'Flights', value: 312 } },
    },
  };
  fixture({
    native: {
      transcript: [
        {
          id: 'owner',
          role: 'assistant',
          content: 'Preparing your dashboard.',
          toolCalls: [],
        },
      ],
    },
    projection: { ownerId: 'owner', spec, state: {} },
    surfaces: [{ ownerId: 'owner', spec }],
  });
  expect(
    screen.getByText('Preparing your dashboard.').closest('details')
  ).toBeNull();
  expect(screen.getByText('312')).toBeTruthy();
});
it('does not publish an unaccepted layout from partial native arguments or state', () => {
  fixture({
    native: {
      transcript: [
        {
          id: 'owner',
          role: 'assistant',
          toolCalls: [
            {
              id: 'render',
              type: 'function',
              function: { name: 'render_spec', arguments: '{"root":' },
            },
          ],
        },
      ],
    },
    busy: true,
    canSubmit: false,
  });
  expect(screen.queryByText('84.2%')).toBeNull();
  expect(screen.getByRole('status', { name: 'Conversation status' }).textContent).toBe(
    'Updating the dashboard…'
  );
  expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
});
it('New and unmount delegate native lifetime to the application', () => {
  const { application, rendered } = fixture();
  fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));
  expect(application.newConversation).toHaveBeenCalledTimes(1);
  rendered.unmount();
  expect(application.dispose).toHaveBeenCalledTimes(1);
});
it('requires New after an unconfirmed outcome and disables Send', () => {
  fixture({ canSubmit: false, error: 'The dashboard could not be confirmed.' });
  expect(
    screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled')
  ).toBe(true);
  expect(screen.getByRole('status', { name: 'Conversation status' }).textContent).toBe(
    'Start a new conversation to continue.'
  );
  expect(screen.getByRole('alert').textContent).toBe(
    'The dashboard could not be confirmed.'
  );
});
const spec = {
  root: 'card',
  elements: {
    card: { type: 'stat_card', props: { label: 'Flights', value: 312 } },
  },
};
const turns = {
  native: {
    transcript: [
      { id: 'u1', role: 'user', content: 'Alpha' },
      {
        id: 'owner',
        role: 'assistant',
        content: JSON.stringify(spec),
        toolCalls: [
          {
            id: 'render-call',
            type: 'function',
            function: { name: 'render_spec', arguments: JSON.stringify(spec) },
          },
        ],
      },
      {
        id: 'render-call',
        role: 'tool',
        toolCallId: 'render-call',
        content: 'rendered',
      },
      { id: 'a1', role: 'assistant', content: 'Reply to Alpha' },
      { id: 'u2', role: 'user', content: 'Beta' },
      { id: 'a2', role: 'assistant', content: 'Reply to Beta' },
    ],
  },
  projection: { ownerId: 'owner', spec, state: {} },
  surfaces: [{ ownerId: 'owner', spec }],
};
const edits = () =>
  screen.getAllByRole('button', { name: 'Edit message' }) as HTMLButtonElement[];
it('a sent message offers Edit, which sends the new text for that message; Cancel sends nothing', () => {
  const { application } = fixture(turns);
  // On the two user rows only, not on assistant or tool rows.
  expect(
    edits().map((edit) =>
      edit.closest('[data-dashboard-message]')?.getAttribute('data-dashboard-message')
    )
  ).toEqual(['u1', 'u2']);
  fireEvent.click(edits()[0]);
  const field = screen.getByRole('textbox', {
    name: 'Message text',
  }) as HTMLTextAreaElement;
  expect(field.value).toBe('Alpha');
  expect(field.closest('[data-dashboard-message]')?.getAttribute('data-dashboard-message')).toBe('u1');
  expect(screen.getByText('Later messages will be removed.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
  expect(application.edit).not.toHaveBeenCalled();
  expect(screen.getByText('Alpha')).toBeTruthy();
  fireEvent.click(edits()[1]);
  // The latest message has nothing after it to remove.
  expect(screen.queryByText('Later messages will be removed.')).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Message text' }), {
    target: { value: 'Gamma' },
  });
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Message text' }), {
    key: 'Enter',
    ctrlKey: true,
  });
  expect(application.edit).toHaveBeenCalledExactlyOnceWith('u2', 'Gamma');
  expect(application.submit).not.toHaveBeenCalled();
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
});
it('Edit is disabled while the dashboard updates and when a new conversation is required', () => {
  const first = fixture({ ...turns, busy: true, canSubmit: false, activity: 'running' });
  expect(edits().map((edit) => edit.disabled)).toEqual([true, true]);
  first.rendered.unmount();
  fixture({ ...turns, canSubmit: false });
  expect(
    screen.getByRole('status', { name: 'Conversation status' }).textContent
  ).toBe('Start a new conversation to continue.');
  expect(edits().map((edit) => edit.disabled)).toEqual([true, true]);
  fireEvent.click(edits()[0]);
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
  cleanup();
  fixture(turns);
  expect(edits().map((edit) => edit.disabled)).toEqual([false, false]);
});
