import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { InterruptsSnapshot } from './application';
import { InterruptsDemo } from './app';
const factory = vi.hoisted(() => vi.fn());
vi.mock('./connection', () => ({ createConnectedApplication: factory }));
afterEach(cleanup);

it('renders actual native text rows literally without interpreting markup or manufacturing message history', () => {
  const text = '<img src=x onerror=alert(1)> **literal**';
  const h = setup({
    rows: [{ id: 'answer', role: 'assistant', content: text }],
  });
  expect(h.view.getByText(text)).toBeTruthy();
  expect(
    h.view.getByRole('region', { name: 'Conversation' }).querySelectorAll('li')
  ).toHaveLength(1);
  expect(h.view.container.querySelector('img')).toBeNull();
  expect(h.application.submit).not.toHaveBeenCalled();
});
function setup(
  update: Partial<InterruptsSnapshot> = {},
  label: 'Shared runtime' | 'Developer runtime' = 'Shared runtime'
) {
  let state: InterruptsSnapshot = {
    threadId: null,
    native: undefined,
    rows: [],
    activity: 'idle',
    busy: false,
    approval: undefined,
    canRespond: false,
    canSubmit: true,
    outcome: null,
    error: null,
    viewGeneration: 0,
    ...update,
  };
  const listeners = new Set<() => void>();
  const application = {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    respond: vi.fn(async () => undefined),
    submit: vi.fn(async () => undefined),
    edit: vi.fn(async () => true),
    stop: vi.fn(async () => undefined),
    newConversation: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
  };
  factory.mockReturnValue(application);
  const onReady = vi.fn();
  const view = render(
    <InterruptsDemo
      connection={{
        url: 'https://example.test/private-agent',
        label,
      }}
      onReady={onReady}
    />
  );
  return {
    view,
    application,
    onReady,
    update(next: Partial<InterruptsSnapshot>) {
      state = { ...state, ...next };
      listeners.forEach((listener) => listener());
    },
  };
}
it.each(['Shared runtime', 'Developer runtime'] as const)(
  'shows the %s label and native conversation without executing or exposing credentials',
  (label) => {
    const h = setup({}, label);
    expect(
      h.view.getByRole('heading', { name: 'AG-UI approvals' })
    ).toBeTruthy();
    expect(
      h.view.getByRole('region', { name: 'Runtime connection', hidden: true }).textContent
    ).toContain(label);
    expect(
      h.view.getByRole('region', { name: 'Conversation' }).querySelector('ol')
    ).toBeTruthy();
    expect(h.view.container.textContent).not.toContain(
      'fictional-secret-never-render'
    );
    expect(h.view.container.textContent).not.toContain('https://example.test');

    expect(h.application.submit).not.toHaveBeenCalled();
    expect(h.onReady).toHaveBeenCalledTimes(1);
    expect(h.view.getByRole('status').textContent).toBe('Ready.');
  }
);
it('uses the visible draft, declines a rejected admission, and preserves that draft', () => {
  const h = setup();
  const input = h.view.getByRole('textbox', {
    name: 'Message',
  }) as HTMLTextAreaElement;
  fireEvent.change(input, {
    target: { value: 'Fictional refund request' },
  });
  fireEvent.click(h.view.getByRole('button', { name: 'Send' }));
  expect(h.application.submit).toHaveBeenCalledWith('Fictional refund request');
  expect(input.value).toBe('Fictional refund request');
});
it('blocks competing controls during execution and leaves Stop available', () => {
  const h = setup({ busy: true, activity: 'running', canSubmit: false });
  expect(
    (
      h.view.getByRole('button', {
        name: 'New conversation',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
  expect(h.view.getByRole('status').textContent).toBe('Processing refund…');
  fireEvent.click(h.view.getByRole('button', { name: 'Stop' }));
  expect(h.application.stop).toHaveBeenCalledTimes(1);
  expect(h.application.submit).not.toHaveBeenCalled();
});
it('clears an admitted draft and resets a later draft when New changes the view generation', () => {
  const h = setup();
  const input = h.view.getByRole('textbox', {
    name: 'Message',
  }) as HTMLTextAreaElement;
  h.application.submit.mockImplementation(async () => {
    h.update({ busy: true, canSubmit: false, activity: 'running' });
  });
  fireEvent.change(input, { target: { value: 'Accepted fictional question' } });
  fireEvent.click(h.view.getByRole('button', { name: 'Send' }));
  expect(input.value).toBe('');
  act(() =>
    h.update({
      busy: false,
      canSubmit: true,
      activity: 'idle',
      outcome: 'success',
    })
  );
  fireEvent.change(input, { target: { value: 'Unsent next draft' } });
  act(() => h.update({ viewGeneration: 1 }));
  expect(input.value).toBe('');
});
it('requires a new conversation after an uncertain outcome and releases the owner on unmount', () => {
  const h = setup({
    canSubmit: false,
    outcome: 'interrupted',
    error: 'The request outcome is uncertain.',
  });
  expect(h.view.getByRole('alert').textContent).toBe(
    'The request outcome is uncertain.'
  );
  expect(h.view.getByRole('status').textContent).toBe(
    'Start a new conversation to continue.'
  );
  expect(
    (
      h.view.getByRole('textbox', {
        name: 'Message',
      }) as HTMLTextAreaElement
    ).disabled
  ).toBe(true);
  fireEvent.click(h.view.getByRole('button', { name: 'New conversation' }));
  expect(h.application.newConversation).toHaveBeenCalledTimes(1);
  h.view.unmount();
  expect(h.application.dispose).toHaveBeenCalledTimes(1);
});

const approval = {
  threadId: 'thread',
  sourceRunId: 'draft',
  pause: 'opaque' as import('./approval-policy').RefundApproval['pause'],
  interruptId: 'interrupt',
  amount: 25,
  customerId: 'cus_demo',
  reason: '<b>Fictional damage</b>',
  rows: [],
};
it('renders the native approval with three explicit authored actions and literal scalar fields', () => {
  const h = setup({ approval, canRespond: true, canSubmit: false });
  expect(h.view.getByRole('heading', { name: 'Refund approval' })).toBeTruthy();
  expect(h.view.getByText('cus_demo')).toBeTruthy();
  expect(h.view.getByText('<b>Fictional damage</b>')).toBeTruthy();
  expect(h.view.container.querySelector('b')).toBeNull();
  expect(h.view.getByRole('status').textContent).toBe(
    'Awaiting your decision.'
  );
  fireEvent.click(h.view.getByRole('button', { name: 'Issue refund' }));
  expect(h.application.respond).toHaveBeenCalledWith(approval, 'approve');
  fireEvent.click(h.view.getByRole('button', { name: "Don't refund" }));
  expect(h.application.respond).toHaveBeenCalledWith(approval, 'cancel');
});
it('captures a valid edited amount once and leaves invalid edits unclaimed', () => {
  const h = setup({ approval, canRespond: true, canSubmit: false });
  const input = h.view.getByRole('spinbutton', { name: 'Edited amount (USD)' });
  fireEvent.change(input, { target: { value: '-1' } });
  expect(
    (
      h.view.getByRole('button', {
        name: 'Edit and approve',
      }) as HTMLButtonElement
    ).disabled
  ).toBe(true);
  fireEvent.click(h.view.getByRole('button', { name: 'Edit and approve' }));
  expect(h.application.respond).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '20' } });
  fireEvent.click(h.view.getByRole('button', { name: 'Edit and approve' }));
  expect(h.application.respond).toHaveBeenCalledWith(approval, 'edit', 20);
});
it('disables all approval actions while resuming and drops the card on New', () => {
  const h = setup({
    approval,
    canRespond: false,
    canSubmit: false,
    busy: true,
    activity: 'running',
  });
  for (const name of ['Issue refund', 'Edit and approve', "Don't refund"])
    expect(
      (h.view.getByRole('button', { name }) as HTMLButtonElement).disabled
    ).toBe(true);
  fireEvent.click(h.view.getByRole('button', { name: 'Issue refund' }));
  expect(h.application.respond).not.toHaveBeenCalled();
  act(() =>
    h.update({
      approval: undefined,
      busy: false,
      canSubmit: true,
      viewGeneration: 1,
    })
  );
  expect(h.view.queryByRole('heading', { name: 'Refund approval' })).toBeNull();
});
it.each([
  ['Issue refund', 'approved', 'Approved: Issue refund'],
  ['Edit and approve', 'approved', 'Approved: Issue refund'],
  ["Don't refund", 'declined', 'Declined: Issue refund'],
] as const)(
  'records %s in the transcript and returns focus to the enabled composer',
  (name, verdict, text) => {
    const h = setup({
      rows: [{ id: 'draft', role: 'assistant', content: 'Draft ready.' }],
      approval,
      canRespond: true,
      canSubmit: false,
    });
    const transcript = h.view.getByRole('region', { name: 'Conversation' });
    // The pending approval renders at the end of the transcript.
    expect(
      transcript.contains(
        h.view.getByRole('heading', { name: 'Refund approval' })
      )
    ).toBe(true);
    h.application.respond.mockImplementation(async () => {
      h.update({ busy: true, canRespond: false, activity: 'running' });
    });
    fireEvent.click(h.view.getByRole('button', { name }));
    expect(h.application.respond).toHaveBeenCalledTimes(1);
    act(() =>
      h.update({
        rows: [
          { id: 'draft', role: 'assistant', content: 'Draft ready.' },
          { id: 'done', role: 'assistant', content: 'Refund settled.' },
        ],
        approval: undefined,
        busy: false,
        canSubmit: true,
        activity: 'idle',
        outcome: 'success',
      })
    );
    const record = transcript.querySelector('.tp-approval-record');
    expect(record?.textContent).toBe(text);
    expect(record?.getAttribute('data-verdict')).toBe(verdict);
    // The record stays after the row the approval followed.
    expect(record?.closest('li')?.textContent).toContain('Draft ready.');
    expect(document.activeElement).toBe(
      h.view.getByRole('textbox', { name: 'Message' })
    );
    act(() => h.update({ viewGeneration: 1 }));
    expect(transcript.querySelector('.tp-approval-record')).toBeNull();
  }
);
const turns = [
  { id: 'u1', role: 'user', content: 'Alpha' },
  { id: 'd1', role: 'assistant', content: 'Draft ready.' },
  { id: 'a1', role: 'assistant', content: 'Refund settled.' },
  { id: 'u2', role: 'user', content: 'Beta' },
  { id: 'd2', role: 'assistant', content: 'Draft ready.' },
  { id: 'a2', role: 'assistant', content: 'Refund settled.' },
] as const;
it('a sent message offers Edit, which sends the new text for that message; Cancel sends nothing', () => {
  const h = setup({ rows: turns });
  const edits = () => h.view.getAllByRole('button', { name: 'Edit message' });
  // User rows only.
  expect(edits()).toHaveLength(2);
  for (const edit of edits())
    expect(edit.closest('li')?.textContent).toMatch(/^User/);
  fireEvent.click(edits()[0]);
  const field = h.view.getByRole('textbox', {
    name: 'Message text',
  }) as HTMLTextAreaElement;
  expect(field.value).toBe('Alpha');
  expect(h.view.getByText('Later messages will be removed.')).toBeTruthy();
  fireEvent.click(h.view.getByRole('button', { name: 'Cancel' }));
  expect(h.view.queryByRole('textbox', { name: 'Message text' })).toBeNull();
  expect(h.application.edit).not.toHaveBeenCalled();
  fireEvent.click(edits()[1]);
  // The latest message has no later message to remove.
  expect(h.view.queryByText('Later messages will be removed.')).toBeNull();
  fireEvent.change(h.view.getByRole('textbox', { name: 'Message text' }), {
    target: { value: 'Gamma' },
  });
  fireEvent.keyDown(h.view.getByRole('textbox', { name: 'Message text' }), {
    key: 'Enter',
    ctrlKey: true,
  });
  expect(h.application.edit).toHaveBeenCalledExactlyOnceWith('u2', 'Gamma');
  expect(h.application.submit).not.toHaveBeenCalled();
  expect(h.view.queryByRole('textbox', { name: 'Message text' })).toBeNull();
});
it('Edit is disabled while a response arrives, while an approval is pending or resuming, and when a new conversation is required', () => {
  const h = setup({ rows: turns });
  const edits = () =>
    h.view.getAllByRole('button', {
      name: 'Edit message',
    }) as HTMLButtonElement[];
  expect(edits().map((edit) => edit.disabled)).toEqual([false, false]);
  act(() => h.update({ busy: true, canSubmit: false, activity: 'running' }));
  expect(edits().map((edit) => edit.disabled)).toEqual([true, true]);
  act(() =>
    h.update({
      busy: false,
      activity: 'idle',
      approval,
      canRespond: true,
      canSubmit: false,
    })
  );
  expect(h.view.getByRole('status').textContent).toBe(
    'Awaiting your decision.'
  );
  expect(edits().map((edit) => edit.disabled)).toEqual([true, true]);
  act(() => h.update({ busy: true, canRespond: false, activity: 'running' }));
  expect(edits().map((edit) => edit.disabled)).toEqual([true, true]);
  act(() =>
    h.update({ busy: false, activity: 'idle', approval: undefined })
  );
  expect(h.view.getByRole('status').textContent).toBe(
    'Start a new conversation to continue.'
  );
  expect(edits().map((edit) => edit.disabled)).toEqual([true, true]);
  fireEvent.click(edits()[0]);
  expect(h.view.queryByRole('textbox', { name: 'Message text' })).toBeNull();
  expect(h.application.edit).not.toHaveBeenCalled();
});
it('an admitted edit removes the approval records of the turns it replaces and keeps earlier ones', () => {
  const h = setup({
    rows: turns.slice(0, 2),
    approval,
    canRespond: true,
    canSubmit: false,
  });
  const transcript = h.view.getByRole('region', { name: 'Conversation' });
  const recordRows = () =>
    [...transcript.querySelectorAll('.tp-approval-record')].map(
      (record) =>
        `${record.closest('li')?.querySelector('p')?.textContent} > ${
          record.textContent
        }`
    );
  h.application.respond.mockImplementation(async () => {
    h.update({ busy: true, canRespond: false, activity: 'running' });
  });
  const settle = (rows: InterruptsSnapshot['rows']) =>
    act(() =>
      h.update({
        rows,
        approval: undefined,
        busy: false,
        canSubmit: true,
        activity: 'idle',
        outcome: 'success',
      })
    );
  fireEvent.click(h.view.getByRole('button', { name: 'Issue refund' }));
  settle(turns.slice(0, 3));
  act(() =>
    h.update({
      rows: turns.slice(0, 5),
      approval: { ...approval, pause: 'second' as typeof approval.pause },
      canRespond: true,
      canSubmit: false,
    })
  );
  fireEvent.click(h.view.getByRole('button', { name: "Don't refund" }));
  settle(turns);
  expect(recordRows()).toEqual([
    'Draft ready. > Approved: Issue refund',
    'Draft ready. > Declined: Issue refund',
  ]);
  const edit = (index: number, text: string) => {
    fireEvent.click(
      h.view.getAllByRole('button', { name: 'Edit message' })[index]
    );
    fireEvent.change(h.view.getByRole('textbox', { name: 'Message text' }), {
      target: { value: text },
    });
    fireEvent.click(
      h.view
        .getByRole('textbox', { name: 'Message text' })
        .closest('li')!
        .querySelector<HTMLButtonElement>(
          '.tp-message-editor__button--send'
        )!
    );
  };
  // A refused edit replaces nothing.
  edit(1, 'Refused');
  expect(h.application.edit).toHaveBeenLastCalledWith('u2', 'Refused');
  expect(recordRows()).toHaveLength(2);
  // An admitted edit of the second turn keeps the first turn's record.
  h.application.edit.mockImplementation(async () => {
    h.update({ busy: true, canSubmit: false, activity: 'running' });
    return true;
  });
  edit(1, 'Gamma');
  expect(h.application.edit).toHaveBeenLastCalledWith('u2', 'Gamma');
  act(() =>
    h.update({
      rows: [...turns.slice(0, 3), { id: 'u3', role: 'user', content: 'Gamma' }],
    })
  );
  expect(recordRows()).toEqual(['Draft ready. > Approved: Issue refund']);
  expect(transcript.querySelector('ol + .tp-approval-record')).toBeNull();
  act(() => h.update({ busy: false, canSubmit: true, activity: 'idle' }));
  // An edit of the first turn leaves no record.
  edit(0, 'Delta');
  expect(h.application.edit).toHaveBeenLastCalledWith('u1', 'Delta');
  act(() => h.update({ rows: [{ id: 'u4', role: 'user', content: 'Delta' }] }));
  expect(transcript.querySelectorAll('.tp-approval-record')).toHaveLength(0);
});
