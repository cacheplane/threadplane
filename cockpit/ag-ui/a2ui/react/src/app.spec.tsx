// @vitest-environment jsdom
import { StrictMode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Session } from '@threadplane/ag-ui';
import { A2uiDemo } from './app';
import {
  createA2uiApplication,
  type A2uiApplication,
  type A2uiSnapshot,
} from './application';
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('StrictMode presentation, suggestion and unmount do not create a native owner or send work', async () => {
  const factory = vi.fn(),
    uuid = vi.spyOn(crypto, 'randomUUID');
  const application = createA2uiApplication({ sessionFactory: factory });
  const view = render(
    <StrictMode>
      <A2uiDemo application={application} onReady={() => undefined} />
    </StrictMode>
  );
  expect(screen.getByRole('region', { name: 'Conversation' }).tabIndex).toBe(0);
  expect(screen.getByRole('status', { name: 'Conversation status' }).textContent).toBe('Ready.');
  fireEvent.click(screen.getByRole('button', { name: 'Try a flight request' }));
  expect(document.activeElement).toBe(
    screen.getByRole('textbox', { name: 'Message' })
  );
  expect(
    (screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement)
      .value
  ).toContain('LAX');
  expect(factory).not.toHaveBeenCalled();
  expect(uuid).not.toHaveBeenCalled();
  view.unmount();
  expect(application.getSnapshot().canSubmit).toBe(true);
  await application.dispose();
});
it('shows bounded escaped unconfirmed native observations without confirmed transcript or controls', async () => {
  // Fake transport control: successful-looking native snapshot, rejected original submit outcome.
  const unconfirmed =
    'PRIVATE_UNCONFIRMED <img src=x onerror=alert(1)> ' + 'x'.repeat(120000);
  const callbacks = new Set<() => void>();
  let state: {
    status: string;
    transcript: readonly Record<string, unknown>[];
    state: object;
    subagents: readonly unknown[];
    run?: unknown;
  } = { status: 'idle', transcript: [], state: {}, subagents: [] };
  const submit = vi.fn(async (text: string) => {
    const user = { id: 'native-user', role: 'user', content: text };
    state = {
      ...state,
      status: 'running',
      transcript: [user],
      run: { id: 'native-run' },
    };
    for (const notify of callbacks) notify();
    state = {
      ...state,
      status: 'idle',
      transcript: [
        user,
        { id: 'native-assistant', role: 'assistant', content: unconfirmed },
      ],
      run: {
        id: 'native-run',
        outcome: 'success',
        terminal: {
          type: 'RUN_FINISHED',
          threadId: 'foreign-thread',
          runId: 'native-run',
        },
      },
    };
    for (const notify of callbacks) notify();
    return 'error';
  });
  const session = {
    getSnapshot: () => state,
    subscribe(notify: () => void) {
      callbacks.add(notify);
      return () => {
        callbacks.delete(notify);
      };
    },
    submit,
    resume: vi.fn(),
    stop: async () => undefined,
    dispose: async () => undefined,
  } as unknown as Session;
  const application = createA2uiApplication({ sessionFactory: () => session });
  expect(await application.submit('flight please')).toBe(false);
  expect(application.getSnapshot().messages).toEqual([]);
  expect(application.getSnapshot().surfaces).toEqual([]);
  const view = render(
    <A2uiDemo application={application} onReady={() => undefined} />
  );
  expect(screen.getByText('Unconfirmed response details')).toBeTruthy();
  const plain = view.container.querySelector('details pre')?.textContent;
  expect(plain).toContain('PRIVATE_UNCONFIRMED');
  expect(plain).toContain('<img');
  expect(plain?.length).toBeLessThanOrEqual(100000);
  expect(view.container.querySelector('img')).toBeNull();
  expect(view.container.querySelectorAll('article')).toHaveLength(0);
  expect(
    (screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement)
      .disabled
  ).toBe(true);
  expect(submit).toHaveBeenCalledTimes(1);
  await application.dispose();
});
/** A stand-in application that publishes the given confirmed state. */
function setup(update: Partial<A2uiSnapshot> = {}) {
  let state: A2uiSnapshot = {
    threadId: 'thread',
    native: undefined,
    messages: [
      { id: 'u1', role: 'user', content: 'Alpha' },
      { id: 'a1', role: 'assistant', content: 'Reply to Alpha' },
      {
        id: 'u2',
        role: 'user',
        content: JSON.stringify({
          version: 'v0.9',
          action: { name: 'modifySearch', context: {} },
        }),
      },
      { id: 'a2', role: 'assistant', content: 'Reply to the action' },
      { id: 'u3', role: 'user', content: 'Beta' },
      { id: 'a3', role: 'assistant', content: 'Reply to Beta' },
    ],
    surfaces: [],
    activeSurface: null,
    activity: 'idle',
    busy: false,
    canSubmit: true,
    error: null,
    outcome: null,
    viewGeneration: 0,
    ...update,
  };
  const listeners = new Set<() => void>();
  const application = {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    submit: vi.fn(async () => true),
    edit: vi.fn(async () => true),
    stop: vi.fn(async () => undefined),
    newConversation: vi.fn(async () => undefined),
    revoke: vi.fn(),
    dispose: vi.fn(async () => undefined),
  };
  render(
    <A2uiDemo
      application={application as unknown as A2uiApplication}
      onReady={() => undefined}
    />
  );
  return {
    application,
    update(change: Partial<A2uiSnapshot>) {
      state = { ...state, ...change };
      for (const listener of [...listeners]) listener();
    },
  };
}
const edits = () =>
  screen.queryAllByRole('button', {
    name: 'Edit message',
  }) as HTMLButtonElement[];
it('offers Edit on typed user messages only', () => {
  setup();
  const rows = screen.getAllByRole('article');
  expect(rows).toHaveLength(6);
  // Typed messages have it; assistant rows and the action a flight view sent do not.
  expect(
    rows.map((row) => !!row.querySelector('button[aria-label="Edit message"]'))
  ).toEqual([true, false, false, false, true, false]);
  expect(rows[2].textContent).toContain('Modify search');
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
});
it('Edit opens the editor with the message text and Cancel closes it with nothing sent', () => {
  const h = setup();
  fireEvent.click(edits()[0]);
  const editor = screen.getByRole('textbox', {
    name: 'Message text',
  }) as HTMLTextAreaElement;
  expect(editor.value).toBe('Alpha');
  expect(screen.getByText('Later messages will be removed.')).toBeTruthy();
  // The open row shows the editor in place of its Edit button.
  expect(edits()).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
  expect(edits()).toHaveLength(2);
  expect(screen.getAllByRole('article')[0].textContent).toContain('Alpha');
  expect(h.application.edit).not.toHaveBeenCalled();
  expect(h.application.submit).not.toHaveBeenCalled();
});
it('the latest message opens without the removal notice, and Send calls edit with its id and the new text', () => {
  const h = setup();
  fireEvent.click(edits()[1]);
  expect(screen.queryByText('Later messages will be removed.')).toBeNull();
  const editor = screen.getByRole('textbox', { name: 'Message text' });
  fireEvent.change(editor, { target: { value: 'Gamma' } });
  fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
  expect(h.application.edit).toHaveBeenCalledExactlyOnceWith('u3', 'Gamma');
  expect(h.application.submit).not.toHaveBeenCalled();
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
});
it('Edit is disabled while a response is awaited and when a new conversation is required', () => {
  const h = setup();
  expect(edits().map((edit) => edit.disabled)).toEqual([false, false]);
  act(() => h.update({ busy: true, canSubmit: false, activity: 'running' }));
  expect(edits().map((edit) => edit.disabled)).toEqual([true, true]);
  act(() =>
    h.update({
      busy: false,
      canSubmit: false,
      activity: 'idle',
      error: 'Stopped. Start a new conversation to continue.',
    })
  );
  expect(edits().map((edit) => edit.disabled)).toEqual([true, true]);
  fireEvent.click(edits()[0]);
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
  expect(h.application.edit).not.toHaveBeenCalled();
});
it('a new conversation closes an open editor', () => {
  const h = setup();
  fireEvent.click(edits()[0]);
  expect(screen.getByRole('textbox', { name: 'Message text' })).toBeTruthy();
  act(() => h.update({ viewGeneration: 1 }));
  expect(screen.queryByRole('textbox', { name: 'Message text' })).toBeNull();
});
