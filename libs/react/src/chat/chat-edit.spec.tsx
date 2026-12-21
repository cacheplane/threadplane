// Editing a sent user message and switching between versions of a turn, as
// Chat offers them from the session's optional `edit`, `selectVersion` and
// `versions`. Each test drives the core fake session the way a session would.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFakeAgentSession,
  type FakeAgentSessionInit,
  type FakeMessageInput,
} from '@threadplane/core/testing';
import { Chat, type ChatProps } from './index';
import { AgentProvider } from '../agent-provider';

afterEach(cleanup);

const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

const conversation = (): FakeMessageInput[] => [
  { id: 'u1', role: 'user', content: 'First question' },
  { id: 'a1', role: 'assistant', content: 'First answer' },
  { id: 'u2', role: 'user', content: 'Second question' },
  { id: 'a2', role: 'assistant', content: 'Second answer' },
];

function setup(
  init: FakeAgentSessionInit = {},
  props: Partial<ChatProps> = {}
) {
  const fake = createFakeAgentSession({
    messages: conversation(),
    commands: ['edit'],
    ...init,
  });
  const view = render(
    <Chat session={fake.session} messageActions {...props} />
  );
  const root = view.container;
  const userRows = () =>
    Array.from(root.querySelectorAll<HTMLElement>('.tp-chat-message--user'));
  const userRow = (text: string) =>
    userRows().find((row) => row.textContent?.includes(text)) ?? null;
  const editButtons = () =>
    Array.from(
      root.querySelectorAll<HTMLButtonElement>(
        'button[aria-label="Edit message"]'
      )
    );
  const editors = () => Array.from(root.querySelectorAll('.tp-message-editor'));
  const textarea = () =>
    view.getByRole('textbox', { name: 'Message text' }) as HTMLTextAreaElement;
  const editorButton = (name: string) =>
    Array.from(
      root.querySelectorAll<HTMLButtonElement>('.tp-message-editor button')
    ).find((button) => button.textContent?.trim() === name)!;
  const type = (value: string) =>
    fireEvent.change(textarea(), { target: { value } });
  const announcements = () =>
    Array.from(root.querySelectorAll('.tp-chat-sr-only[role="status"]')).map(
      (el) => el.textContent?.trim() ?? ''
    );
  const switcher = (text: string) =>
    userRow(text)?.nextElementSibling?.querySelector('.tp-message-versions') ??
    null;
  return {
    fake,
    view,
    root,
    userRows,
    userRow,
    editButtons,
    editors,
    textarea,
    editorButton,
    type,
    announcements,
    switcher,
  };
}

describe('Chat — editing a sent message', () => {
  it('offers Edit under each finished user message when the session has edit', () => {
    const { editButtons, view } = setup();
    expect(editButtons()).toHaveLength(2);
    // The user-message actions show Edit alone; assistant actions are unchanged.
    expect(view.getAllByRole('button', { name: 'Copy' })).toHaveLength(2);
  });

  it('offers no Edit for a session without the command', () => {
    const { editButtons, fake } = setup({ commands: [] });
    expect(fake.session.edit).toBeUndefined();
    expect(editButtons()).toHaveLength(0);
  });

  it('offers no Edit while the built-in actions are off', () => {
    const fake = createFakeAgentSession({
      messages: conversation(),
      commands: ['edit'],
    });
    const view = render(<Chat session={fake.session} />);
    expect(
      view.queryAllByRole('button', { name: 'Edit message' })
    ).toHaveLength(0);
  });

  it('offers no Edit for a message with non-text content or an A2UI action', () => {
    const { editButtons } = setup({
      messages: [
        {
          id: 'u1',
          role: 'user',
          content: 'Look at this',
          blocks: [
            { type: 'text', text: 'Look at this' },
            { type: 'image', url: 'https://example.test/cat.png' },
          ],
        },
        { id: 'a1', role: 'assistant', content: 'A cat' },
        {
          id: 'u2',
          role: 'user',
          content: JSON.stringify({
            version: '1.0',
            action: { name: 'bookingSubmit', userMessage: 'Book it' },
          }),
        },
        { id: 'a2', role: 'assistant', content: 'Booked' },
        {
          id: 'u3',
          role: 'user',
          content: 'Plain',
          blocks: [{ type: 'text', text: 'Plain' }],
        },
      ],
    });
    expect(editButtons()).toHaveLength(1);
  });

  it('disables Edit during a run', () => {
    const { fake, editButtons } = setup();
    expect(editButtons()[0].disabled).toBe(false);
    act(() => fake.setStatus('running'));
    expect(editButtons()[0].disabled).toBe(true);
  });

  it('opens an editor holding the text, focused, in place of the message', () => {
    const { editButtons, editors, textarea, userRow } = setup();
    fireEvent.click(editButtons()[1]);
    expect(editors()).toHaveLength(1);
    expect(userRow('Second question')).toBeNull();
    expect(textarea().value).toBe('Second question');
    expect(document.activeElement).toBe(textarea());
  });

  it('keeps one editor open at a time', () => {
    const { editButtons, editors, textarea } = setup();
    fireEvent.click(editButtons()[0]);
    fireEvent.click(editButtons()[0]);
    expect(editors()).toHaveLength(1);
    expect(textarea().value).toBe('Second question');
  });

  it('sends through session.edit and moves focus to the edited message', async () => {
    const { fake, editButtons, editorButton, type, editors, userRows } =
      setup();
    fireEvent.click(editButtons()[1]);
    type('Better question');
    fireEvent.click(editorButton('Send'));

    expect(fake.edits).toEqual([
      { messageId: 'u2', content: 'Better question' },
    ]);
    await settle();
    expect(editors()).toHaveLength(0);
    // The session gave the new user message a new id: focus follows the row, not the id.
    const rows = userRows();
    expect(rows[1].textContent).toContain('Better question');
    expect(document.activeElement).toBe(rows[1]);
  });

  it('shows the edited text and keeps focus on the edited row when the session replaces the transcript later', async () => {
    let replace!: () => void;
    let finish!: () => void;
    const { fake, editButtons, editorButton, type, userRows, root } = setup({
      // A session that reads its history before it replaces the transcript,
      // then runs until the test finishes the run.
      beforeEdit: () => new Promise<void>((resolve) => (replace = resolve)),
      onEdit: () => new Promise<void>((resolve) => (finish = resolve)),
    });
    fireEvent.click(editButtons()[1]);
    type('Better question');
    fireEvent.click(editorButton('Send'));
    await settle();

    // The old row stays until the session replaces it, showing the edited text.
    const old = userRows()[1];
    expect(old.textContent).toContain('Better question');
    expect(old.textContent).not.toContain('Second question');
    expect(document.activeElement).toBe(old);

    await act(async () => replace());
    await settle();
    // The run is still going: focus moved to the new row at the same position.
    expect(fake.edits).toEqual([
      { messageId: 'u2', content: 'Better question' },
    ]);
    expect(old.isConnected).toBe(false);
    expect(userRows()[1].textContent).toContain('Better question');
    expect(document.activeElement).toBe(userRows()[1]);
    expect(root.contains(document.activeElement)).toBe(true);

    await act(async () => finish());
    await settle();
    expect(document.activeElement).toBe(userRows()[1]);
  });

  it('moves focus to the new row when the edited run ends before the next render', async () => {
    let replace!: () => void;
    const { editButtons, editorButton, type, userRows } = setup({
      beforeEdit: () => new Promise<void>((resolve) => (replace = resolve)),
    });
    fireEvent.click(editButtons()[1]);
    type('Better question');
    fireEvent.click(editorButton('Send'));
    await settle();

    await act(async () => replace());
    await settle();
    expect(userRows()[1].textContent).toContain('Better question');
    expect(document.activeElement).toBe(userRows()[1]);
  });

  it('reopens the editor with the text kept when the session refuses the edit', async () => {
    const { fake, editButtons, editorButton, type, editors, textarea, userRow } =
      setup({
        beforeEdit: () => Promise.reject(new Error('No prompt checkpoint')),
      });
    fireEvent.click(editButtons()[0]);
    type('Kept draft');
    fireEvent.click(editorButton('Send'));
    await settle();
    await settle();

    expect(fake.edits).toHaveLength(1);
    expect(editors()).toHaveLength(1);
    expect(userRow('First question')).toBeNull();
    expect(textarea().value).toBe('Kept draft');
    expect(document.activeElement).toBe(textarea());
  });

  it('disables Send while the session runs, keeping the editor and its text', () => {
    const { fake, editButtons, editorButton, type, editors, textarea } =
      setup();
    fireEvent.click(editButtons()[0]);
    type('Kept text');
    act(() => fake.setStatus('running'));
    expect(editorButton('Send').disabled).toBe(true);
    fireEvent.keyDown(textarea(), { key: 'Enter', ctrlKey: true });
    expect(fake.edits).toEqual([]);
    expect(editors()).toHaveLength(1);
    expect(textarea().value).toBe('Kept text');
  });

  it('disables Send while input is blocked', () => {
    const { fake, editButtons, editorButton, type } = setup();
    fireEvent.click(editButtons()[0]);
    type('Kept text');
    act(() => fake.set({ inputBlocked: { reason: 'recovering' } }));
    expect(editorButton('Send').disabled).toBe(true);
  });

  it('lets the app handle the edit itself', async () => {
    const onEdit = vi.fn();
    const { fake, editButtons, editorButton, type, editors } = setup(
      {},
      { messageActions: { onEdit } }
    );
    fireEvent.click(editButtons()[0]);
    type('Mine');
    fireEvent.click(editorButton('Send'));
    await settle();
    expect(onEdit).toHaveBeenCalledWith('u1', 'Mine');
    expect(fake.edits).toEqual([]);
    expect(editors()).toHaveLength(0);
  });

  it('swallows an edit the session refused', async () => {
    const { fake, editButtons, editorButton, type } = setup({
      onEdit: () => {
        throw new Error('refused');
      },
    });
    fireEvent.click(editButtons()[0]);
    type('Edited');
    fireEvent.click(editorButton('Send'));
    await settle();
    expect(fake.edits).toHaveLength(1);
  });

  it('announces the version on screen after an edit on a session that keeps versions', async () => {
    const { editButtons, editorButton, type, announcements } = setup({
      commands: ['edit', 'selectVersion'],
      onEdit: (fake) => {
        const users = fake.session
          .getSnapshot()
          .messages.filter((m) => m.role === 'user');
        fake.setVersions({
          [users[users.length - 1].id]: { index: 1, count: 2 },
        });
      },
    });
    fireEvent.click(editButtons()[1]);
    type('Better question');
    fireEvent.click(editorButton('Send'));
    await settle();
    await settle();
    expect(announcements()).toContain('Showing version 2 of 2');
  });

  it('announces nothing extra after an edit on a session without versions', async () => {
    const { editButtons, editorButton, type, announcements } = setup();
    fireEvent.click(editButtons()[1]);
    type('Better question');
    fireEvent.click(editorButton('Send'));
    await settle();
    await settle();
    expect(
      announcements().some((text) => text.startsWith('Showing version'))
    ).toBe(false);
  });

  it('cancels without editing and returns focus to the Edit button', () => {
    const { fake, editButtons, editorButton, editors, userRow } = setup();
    fireEvent.click(editButtons()[0]);
    fireEvent.click(editorButton('Cancel'));
    expect(fake.edits).toEqual([]);
    expect(editors()).toHaveLength(0);
    expect(userRow('First question')).not.toBeNull();
    expect(document.activeElement).toBe(editButtons()[0]);
  });

  it('cancels on Escape without closing an enclosing handler', () => {
    const outer = vi.fn();
    const fake = createFakeAgentSession({
      messages: conversation(),
      commands: ['edit'],
    });
    const view = render(
      <div onKeyDown={outer}>
        <Chat session={fake.session} messageActions />
      </div>
    );
    fireEvent.click(view.getAllByRole('button', { name: 'Edit message' })[0]);
    fireEvent.keyDown(view.getByRole('textbox', { name: 'Message text' }), {
      key: 'Escape',
    });
    expect(view.container.querySelector('.tp-message-editor')).toBeNull();
    expect(outer).not.toHaveBeenCalled();
  });

  it('warns that later messages will be removed on a session without versions', () => {
    const { editButtons, root, textarea } = setup();
    fireEvent.click(editButtons()[0]);
    const editor = root.querySelector('.tp-message-editor')!;
    expect(editor.textContent).toContain('Later messages will be removed');
    const describedBy = textarea().getAttribute('aria-describedby')!;
    expect(document.getElementById(describedBy)?.textContent).toBe(
      'Later messages will be removed'
    );
  });

  it('does not warn when editing the last user message', () => {
    const { editButtons, root } = setup();
    fireEvent.click(editButtons()[1]);
    expect(root.querySelector('.tp-message-editor')!.textContent).not.toContain(
      'Later messages will be removed'
    );
  });

  it('does not warn on a session that keeps versions', () => {
    const { editButtons, root } = setup({
      commands: ['edit', 'selectVersion'],
    });
    fireEvent.click(editButtons()[0]);
    expect(root.querySelector('.tp-message-editor')!.textContent).not.toContain(
      'Later messages will be removed'
    );
  });

  it('editor closes when its message leaves the transcript', () => {
    const { fake, view, editButtons, editors, textarea } = setup();
    fireEvent.click(editButtons()[0]);
    expect(editors()).toHaveLength(1);
    expect(document.activeElement).toBe(textarea());

    act(() =>
      fake.set({
        messages: [{ id: 'u9', role: 'user', content: 'Another thread' }],
      })
    );
    expect(editors()).toHaveLength(0);
    // Focus was in the removed editor: it continues in the composer.
    expect(document.activeElement).toBe(
      view.getByRole('textbox', { name: 'Message' })
    );

    // The message coming back does not reopen a stale editor.
    act(() => fake.set({ messages: conversation() }));
    expect(editors()).toHaveLength(0);
  });
});

describe('Chat — switching versions', () => {
  const versioned = (
    onSelectVersion?: FakeAgentSessionInit['onSelectVersion'],
    props: Partial<ChatProps> = {}
  ) =>
    setup(
      {
        commands: ['edit', 'selectVersion'],
        versions: { u2: { index: 1, count: 3 } },
        ...(onSelectVersion && { onSelectVersion }),
      },
      props
    );

  it('shows the switcher under a user message with a versions entry only', () => {
    const { switcher } = versioned();
    expect(switcher('First question')).toBeNull();
    expect(switcher('Second question')!.textContent).toContain('2 of 3');
  });

  it('shows the switcher while the built-in actions are off', () => {
    const fake = createFakeAgentSession({
      messages: conversation(),
      versions: { u2: { index: 1, count: 3 } },
    });
    const view = render(<Chat session={fake.session} />);
    expect(view.getByRole('group', { name: 'Message versions' })).toBeTruthy();
  });

  it('selects a version through session.selectVersion', async () => {
    const { fake, switcher } = versioned();
    const button = (name: string) =>
      switcher('Second question')!.querySelector<HTMLButtonElement>(
        `button[aria-label="${name}"]`
      )!;
    fireEvent.click(button('Next version'));
    fireEvent.click(button('Previous version'));
    await settle();
    expect(fake.versionSelections).toEqual([
      { messageId: 'u2', index: 2 },
      { messageId: 'u2', index: 0 },
    ]);
  });

  it('announces a selection the session refuses', async () => {
    const { switcher, announcements } = versioned(() => {
      throw new Error('That version waits on a decision.');
    });
    fireEvent.click(
      switcher('Second question')!.querySelector<HTMLButtonElement>(
        'button[aria-label="Previous version"]'
      )!
    );
    await settle();
    await settle();
    expect(switcher('Second question')!.textContent).toContain('2 of 3');
    expect(announcements()).toContain('That version cannot be shown.');
  });

  it('disables the switcher during a run', () => {
    const { fake, switcher } = versioned();
    act(() => fake.setStatus('running'));
    const buttons = Array.from(
      switcher('Second question')!.querySelectorAll<HTMLButtonElement>('button')
    );
    expect(buttons).toHaveLength(2);
    expect(buttons.every((button) => button.disabled)).toBe(true);
  });

  it('announces the version when the selected version shows a user message with another id', async () => {
    const { switcher, announcements } = versioned((fake) => {
      // The earlier version's prompt is another message: its row and switcher are new.
      fake.set({
        messages: [
          ...conversation().slice(0, 2),
          { id: 'u2-v1', role: 'user', content: 'Original second question' },
          { id: 'a2-v1', role: 'assistant', content: 'Original answer' },
        ],
      });
      fake.setVersions({ 'u2-v1': { index: 0, count: 3 } });
    });
    fireEvent.click(
      switcher('Second question')!.querySelector<HTMLButtonElement>(
        'button[aria-label="Previous version"]'
      )!
    );
    await settle();
    await settle();
    expect(switcher('Original second question')!.textContent).toContain(
      '1 of 3'
    );
    expect(announcements()).toContain('Showing version 1 of 3');
  });

  it('announces the same remounted version again when it is selected twice', async () => {
    let n = 0;
    const { root, switcher } = setup({
      commands: ['edit', 'selectVersion'],
      versions: { u2: { index: 1, count: 3 } },
      onSelectVersion: (fake) => {
        // Each selection shows a user message with a fresh id.
        const id = `u2-v${++n}`;
        fake.set({
          messages: [
            ...conversation().slice(0, 2),
            { id, role: 'user', content: `Version ${n}` },
          ],
        });
        fake.setVersions({ [id]: { index: 1, count: 3 } });
      },
    });
    const region = root.querySelector(
      '.tp-chat > .tp-chat-sr-only[role="status"]'
    )!;
    fireEvent.click(
      switcher('Second question')!.querySelector<HTMLButtonElement>(
        'button[aria-label="Previous version"]'
      )!
    );
    await settle();
    await settle();
    expect(region.textContent).toBe('Showing version 1 of 3');

    const texts: string[] = [];
    const observer = new MutationObserver(() =>
      texts.push(region.textContent ?? '')
    );
    observer.observe(region, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    fireEvent.click(
      switcher('Version 1')!.querySelector<HTMLButtonElement>(
        'button[aria-label="Previous version"]'
      )!
    );
    await settle();
    await settle();
    observer.disconnect();
    // Cleared first, so a live region reads the repeated text again.
    expect(texts).toEqual(['', 'Showing version 1 of 3']);
  });

  it('calls onBranchChange with the session branch when it changes, not on mount', async () => {
    const onBranchChange = vi.fn();
    const { fake, switcher } = versioned(
      (session) => {
        session.set({ branch: 'branch-2' });
        session.setVersions({ u2: { index: 2, count: 3 } });
      },
      { onBranchChange }
    );
    expect(onBranchChange).not.toHaveBeenCalled();

    fireEvent.click(
      switcher('Second question')!.querySelector<HTMLButtonElement>(
        'button[aria-label="Next version"]'
      )!
    );
    await settle();
    expect(fake.session.getSnapshot().branch).toBe('branch-2');
    expect(onBranchChange.mock.calls).toEqual([['branch-2']]);
    expect(switcher('Second question')!.textContent).toContain('3 of 3');

    act(() => fake.set({ branch: undefined }));
    expect(onBranchChange.mock.calls).toEqual([['branch-2'], [undefined]]);
  });

  it('calls onBranchChange with undefined when the session is replaced while a branch was shown', () => {
    const onBranchChange = vi.fn();
    const first = createFakeAgentSession({
      messages: conversation(),
      branch: 'branch-2',
    });
    const view = render(
      <Chat session={first.session} onBranchChange={onBranchChange} />
    );
    expect(onBranchChange).not.toHaveBeenCalled();

    const second = createFakeAgentSession({ messages: conversation() });
    view.rerender(
      <Chat session={second.session} onBranchChange={onBranchChange} />
    );
    expect(onBranchChange.mock.calls).toEqual([[undefined]]);

    // From the default path to another session's default path: nothing.
    const third = createFakeAgentSession({ messages: conversation() });
    view.rerender(
      <Chat session={third.session} onBranchChange={onBranchChange} />
    );
    expect(onBranchChange.mock.calls).toEqual([[undefined]]);
  });
});

describe('Chat — a session that loads after the chat mounts', () => {
  it('offers Edit, Regenerate and the version switcher once it arrives', async () => {
    const fake = createFakeAgentSession({
      messages: conversation(),
      commands: ['edit', 'regenerate', 'selectVersion'],
      versions: { u2: { index: 1, count: 2 } },
    });
    let resolve!: (session: typeof fake.session) => void;
    const loaded = new Promise<typeof fake.session>((r) => (resolve = r));
    const view = render(
      <AgentProvider createSession={() => loaded}>
        <Chat messageActions />
      </AgentProvider>
    );
    await settle();
    resolve(fake.session);
    await settle();
    await settle();
    const root = view.container;
    expect(root.querySelectorAll('button[aria-label="Edit message"]').length).toBeGreaterThan(0);
    expect(root.querySelector('button[title="Regenerate"]')).not.toBeNull();
    expect(root.querySelector('.tp-message-versions')).not.toBeNull();
  });
});

describe('Chat — focus after switching versions', () => {
  const focused = () => document.activeElement as HTMLElement | null;

  it('moves focus to the new switcher when the version shows another user message', async () => {
    const { switcher } = setup({
      commands: ['edit', 'selectVersion'],
      versions: { u2: { index: 1, count: 3 } },
      onSelectVersion: (fake) => {
        fake.set({
          messages: [
            ...conversation().slice(0, 2),
            { id: 'u2-v1', role: 'user', content: 'Original second question' },
            { id: 'a2-v1', role: 'assistant', content: 'Original answer' },
          ],
        });
        fake.setVersions({ 'u2-v1': { index: 0, count: 3 } });
      },
    });
    const previous = switcher('Second question')!.querySelector<HTMLButtonElement>(
      'button[aria-label="Previous version"]'
    )!;
    previous.focus();
    fireEvent.click(previous);
    await settle();
    await settle();
    // The first version has no previous one, so focus takes the other button.
    const next = switcher('Original second question')!.querySelector(
      'button[aria-label="Next version"]'
    );
    expect(focused()).toBe(next);
  });

  it('keeps focus in the switcher when the clicked button reaches the end', async () => {
    const { switcher } = setup({
      commands: ['edit', 'selectVersion'],
      versions: { u2: { index: 1, count: 3 } },
      onSelectVersion: (fake) =>
        fake.setVersions({
          u2: { index: fake.versionSelections.at(-1)!.index, count: 3 },
        }),
    });
    const next = switcher('Second question')!.querySelector<HTMLButtonElement>(
      'button[aria-label="Next version"]'
    )!;
    next.focus();
    fireEvent.click(next);
    await settle();
    await settle();
    expect(next.disabled).toBe(true);
    expect(focused()).toBe(
      switcher('Second question')!.querySelector('button[aria-label="Previous version"]')
    );
  });

  it('keeps focus on the clicked button while it can still be used', async () => {
    const { switcher } = setup({
      commands: ['edit', 'selectVersion'],
      versions: { u2: { index: 2, count: 3 } },
      onSelectVersion: (fake) =>
        fake.setVersions({
          u2: { index: fake.versionSelections.at(-1)!.index, count: 3 },
        }),
    });
    const previous = switcher('Second question')!.querySelector<HTMLButtonElement>(
      'button[aria-label="Previous version"]'
    )!;
    previous.focus();
    fireEvent.click(previous);
    await settle();
    await settle();
    expect(switcher('Second question')!.textContent).toContain('2 of 3');
    expect(focused()).toBe(previous);
  });
});
