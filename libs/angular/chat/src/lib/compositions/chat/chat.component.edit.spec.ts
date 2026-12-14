// Editing a sent user message and switching between versions of a turn, as
// <chat> offers them from the agent's optional `edit`, `selectVersion` and
// `versions`. Each test drives a mock agent the way a session would.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ChatComponent } from './chat.component';
import { mockAgent, type MockAgent, type MockAgentOptions } from '../../testing/mock-agent';
import type { FakeMessageInput } from '@threadplane/core/testing';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
const announcements = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('.chat-sr-only[role="status"]')).map((el) => el.textContent!.trim());

const conversation = (): FakeMessageInput[] => [
  { id: 'u1', role: 'user', content: 'First question' },
  { id: 'a1', role: 'assistant', content: 'First answer' },
  { id: 'u2', role: 'user', content: 'Second question' },
  { id: 'a2', role: 'assistant', content: 'Second answer' },
];

function mount(agent: MockAgent): ComponentFixture<ChatComponent> {
  const fixture = TestBed.createComponent(ChatComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.componentRef.setInput('agent', agent);
  fixture.detectChanges();
  return fixture;
}

function setup(options: MockAgentOptions = {}) {
  const agent = mockAgent({ messages: conversation(), commands: ['edit'], ...options });
  const fixture = mount(agent);
  const root = fixture.nativeElement as HTMLElement;
  const userRow = (id: string) => root.querySelector<HTMLElement>(`chat-message[data-message-id="${id}"]`);
  const editButton = (id: string) => userRow(id)?.querySelector<HTMLButtonElement>('button[aria-label="Edit message"]') ?? null;
  const editors = () => Array.from(root.querySelectorAll('chat-message-editor'));
  const editorButton = (name: string) =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('chat-message-editor button')).find((b) => b.textContent!.trim() === name)!;
  const textarea = () => root.querySelector<HTMLTextAreaElement>('chat-message-editor textarea')!;
  const type = (value: string) => {
    textarea().value = value;
    textarea().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const render = () => fixture.detectChanges();
  return { agent, fixture, root, userRow, editButton, editors, editorButton, textarea, type, render };
}

describe('ChatComponent — editing a sent message', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [ChatComponent] }));
  afterEach(() => document.body.replaceChildren());

  it('offers Edit under each finished user message when the agent has edit', () => {
    const { editButton, root } = setup();
    expect(editButton('u1')).not.toBeNull();
    expect(editButton('u2')).not.toBeNull();
    // Assistant rows keep their own actions and gain no Edit.
    expect(root.querySelectorAll('button[aria-label="Edit message"]')).toHaveLength(2);
  });

  it('offers no Edit for an agent without the command', () => {
    const { editButton, agent } = setup({ commands: [] });
    expect(agent.edit).toBeUndefined();
    expect(editButton('u1')).toBeNull();
  });

  it('offers no Edit for a message with non-text content', () => {
    const { editButton } = setup({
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
        { id: 'u2', role: 'user', content: 'Plain', blocks: [{ type: 'text', text: 'Plain' }] },
      ],
    });
    expect(editButton('u1')).toBeNull();
    expect(editButton('u2')).not.toBeNull();
  });

  it('disables Edit during a run', () => {
    const { agent, editButton, render } = setup();
    expect(editButton('u1')!.disabled).toBe(false);
    agent.status.set('running');
    render();
    expect(editButton('u1')!.disabled).toBe(true);
  });

  it('opens an editor holding the text, focused, in place of the message', () => {
    const { editButton, editors, textarea, userRow, render } = setup();
    editButton('u2')!.click();
    render();
    expect(editors()).toHaveLength(1);
    expect(userRow('u2')).toBeNull();
    expect(textarea().value).toBe('Second question');
    expect(document.activeElement).toBe(textarea());
  });

  it('keeps one editor open at a time', () => {
    const { editButton, editors, textarea, render } = setup();
    editButton('u1')!.click();
    render();
    editButton('u2')!.click();
    render();
    expect(editors()).toHaveLength(1);
    expect(textarea().value).toBe('Second question');
  });

  it('sends through agent.edit, emits edit, and moves focus to the edited message', async () => {
    const { agent, fixture, editButton, editorButton, type, editors, root, render } = setup();
    const emitted: { messageId: string; content: string }[] = [];
    fixture.componentInstance.edit.subscribe((event) => emitted.push(event));

    editButton('u2')!.click();
    render();
    type('Better question');
    editorButton('Send').click();
    render();

    expect(agent.fake.edits).toEqual([{ messageId: 'u2', content: 'Better question' }]);
    await settle();
    expect(emitted).toEqual([{ messageId: 'u2', content: 'Better question' }]);
    expect(editors()).toHaveLength(0);
    // The session gave the new user message a new id: focus follows the row, not the id.
    const rows = Array.from(root.querySelectorAll<HTMLElement>('chat-message[data-role="user"]'));
    expect(rows[1].textContent).toContain('Better question');
    expect(document.activeElement).toBe(rows[1]);
  });

  it('shows the edited text and keeps focus on the edited row when the session replaces the transcript later', async () => {
    let replace!: () => void;
    let finish!: () => void;
    const { agent, fixture, root, editButton, editorButton, type, userRow, render } = setup({
      // A session that reads its history before it replaces the transcript,
      // then runs until the test finishes the run.
      beforeEdit: () => new Promise<void>((resolve) => (replace = resolve)),
      onEdit: () => new Promise<void>((resolve) => (finish = resolve)),
    });
    const emitted: unknown[] = [];
    fixture.componentInstance.edit.subscribe((event) => emitted.push(event));
    editButton('u2')!.click();
    render();
    type('Better question');
    editorButton('Send').click();
    render();
    await settle();
    render();

    // The old row stays until the session replaces it, showing the edited text.
    expect(userRow('u2')!.textContent).toContain('Better question');
    expect(userRow('u2')!.textContent).not.toContain('Second question');
    expect(document.activeElement).toBe(userRow('u2'));

    replace();
    await settle();
    render();
    await settle();
    // The run is still going: focus moved to the new row at the same position.
    expect(agent.fake.edits).toEqual([{ messageId: 'u2', content: 'Better question' }]);
    expect(userRow('u2')).toBeNull();
    const rows = () => Array.from(root.querySelectorAll<HTMLElement>('chat-message[data-role="user"]'));
    expect(rows()[1].textContent).toContain('Better question');
    expect(document.activeElement).toBe(rows()[1]);
    expect(emitted).toEqual([]);

    finish();
    await settle();
    render();
    expect(emitted).toEqual([{ messageId: 'u2', content: 'Better question' }]);
    expect(document.activeElement).toBe(rows()[1]);
  });

  it('moves focus to the new row when the edited run ends before the next render', async () => {
    let replace!: () => void;
    const { root, editButton, editorButton, type, render } = setup({
      beforeEdit: () => new Promise<void>((resolve) => (replace = resolve)),
    });
    editButton('u2')!.click();
    render();
    type('Better question');
    editorButton('Send').click();
    render();
    await settle();
    render();

    replace();
    await settle();
    render();
    await settle();
    const rows = Array.from(root.querySelectorAll<HTMLElement>('chat-message[data-role="user"]'));
    expect(rows[1].textContent).toContain('Better question');
    expect(document.activeElement).toBe(rows[1]);
  });

  it('reopens the editor with the text kept when the session refuses the edit', async () => {
    const { agent, editButton, editorButton, type, editors, textarea, userRow, render } = setup({
      beforeEdit: () => Promise.reject(new Error('No prompt checkpoint')),
    });
    editButton('u1')!.click();
    render();
    type('Kept draft');
    editorButton('Send').click();
    render();
    await settle();
    render();
    await settle();

    expect(agent.fake.edits).toHaveLength(1);
    expect(editors()).toHaveLength(1);
    expect(userRow('u1')).toBeNull();
    expect(textarea().value).toBe('Kept draft');
    expect(document.activeElement).toBe(textarea());
  });

  it('disables Send while the agent runs, keeping the editor and its text', () => {
    const { agent, fixture, editButton, editorButton, type, editors, textarea, render } = setup();
    editButton('u1')!.click();
    render();
    type('Kept text');
    agent.status.set('running');
    render();
    expect(editorButton('Send').disabled).toBe(true);

    // The programmatic path refuses too, and leaves the editor open.
    fixture.componentInstance.onEditSend('u1', 'Kept text');
    render();
    expect(agent.fake.edits).toEqual([]);
    expect(editors()).toHaveLength(1);
    expect(textarea().value).toBe('Kept text');
  });

  it('emits edit only for an edit the session took', async () => {
    const { agent, fixture, editButton, editorButton, type, render } = setup({
      onEdit: () => { throw new Error('refused'); },
    });
    const emitted: unknown[] = [];
    fixture.componentInstance.edit.subscribe((event) => emitted.push(event));
    editButton('u1')!.click();
    render();
    type('Edited');
    editorButton('Send').click();
    render();
    await settle();
    expect(agent.fake.edits).toHaveLength(1);
    expect(emitted).toEqual([]);
  });

  it('announces the version on screen after an edit on a session that keeps versions', async () => {
    const { root, editButton, editorButton, type, render } = setup({
      commands: ['edit', 'selectVersion'],
      onEdit: (fake) => {
        const users = fake.session.getSnapshot().messages.filter((m) => m.role === 'user');
        fake.setVersions({ [users[users.length - 1].id]: { index: 1, count: 2 } });
      },
    });
    editButton('u2')!.click();
    render();
    type('Better question');
    editorButton('Send').click();
    render();
    await settle();
    await settle();
    render();
    expect(announcements(root)).toContain('Showing version 2 of 2');
  });

  it('announces nothing extra after an edit on a session without versions', async () => {
    const { root, editButton, editorButton, type, render } = setup();
    editButton('u2')!.click();
    render();
    type('Better question');
    editorButton('Send').click();
    render();
    await settle();
    await settle();
    render();
    expect(announcements(root).some((text) => text.startsWith('Showing version'))).toBe(false);
  });

  it('cancels without editing and returns focus to the Edit button', () => {
    const { agent, editButton, editorButton, editors, userRow, render } = setup();
    editButton('u1')!.click();
    render();
    editorButton('Cancel').click();
    render();

    expect(agent.fake.edits).toEqual([]);
    expect(editors()).toHaveLength(0);
    expect(userRow('u1')!.textContent).toContain('First question');
    expect(document.activeElement).toBe(editButton('u1'));
  });

  it('warns that later messages will be removed on a session without versions', () => {
    const { editButton, root, render } = setup();
    editButton('u1')!.click();
    render();
    expect(root.querySelector('chat-message-editor')!.textContent).toContain('Later messages will be removed');
  });

  it('does not warn when editing the last user message', () => {
    const { editButton, root, render } = setup();
    editButton('u2')!.click();
    render();
    expect(root.querySelector('chat-message-editor')!.textContent).not.toContain('Later messages will be removed');
  });

  it('does not warn on a session that keeps versions', () => {
    const { editButton, root, render } = setup({ commands: ['edit', 'selectVersion'] });
    editButton('u1')!.click();
    render();
    expect(root.querySelector('chat-message-editor')!.textContent).not.toContain('Later messages will be removed');
  });

  it('editor closes when its message leaves the transcript', async () => {
    const { agent, root, editButton, editors, textarea, render } = setup();
    editButton('u1')!.click();
    render();
    expect(editors()).toHaveLength(1);
    expect(document.activeElement).toBe(textarea());

    agent.messages.set([{ id: 'u9', role: 'user', content: 'Another thread' }]);
    render();
    expect(editors()).toHaveLength(0);
    // Focus was in the removed editor: it continues in the composer.
    await frame();
    expect(document.activeElement).toBe(root.querySelector('chat-input textarea'));

    // The message coming back does not reopen a stale editor.
    agent.messages.set(conversation());
    render();
    expect(editors()).toHaveLength(0);
  });
});

describe('ChatComponent — switching versions', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [ChatComponent] }));
  afterEach(() => document.body.replaceChildren());

  const versioned = (onSelectVersion?: MockAgentOptions['onSelectVersion']) =>
    setup({
      commands: ['edit', 'selectVersion'],
      versions: { u2: { index: 1, count: 3 } },
      ...(onSelectVersion && { onSelectVersion }),
    });

  it('shows the switcher under a user message with a versions entry only', () => {
    const { userRow } = versioned();
    expect(userRow('u1')!.querySelector('chat-message-versions')).toBeNull();
    const switcher = userRow('u2')!.querySelector('chat-message-versions')!;
    expect(switcher.textContent).toContain('2 of 3');
  });

  it('selects a version through agent.selectVersion', async () => {
    const { agent, userRow } = versioned();
    userRow('u2')!.querySelector<HTMLButtonElement>('button[aria-label="Next version"]')!.click();
    userRow('u2')!.querySelector<HTMLButtonElement>('button[aria-label="Previous version"]')!.click();
    await Promise.resolve();
    expect(agent.fake.versionSelections).toEqual([
      { messageId: 'u2', index: 2 },
      { messageId: 'u2', index: 0 },
    ]);
  });

  it('announces a selection the agent refuses', async () => {
    const { root, userRow, render } = versioned(() => {
      throw new Error('That version waits on a decision.');
    });
    userRow('u2')!.querySelector<HTMLButtonElement>('button[aria-label="Previous version"]')!.click();
    await settle();
    await settle();
    render();

    expect(userRow('u2')!.querySelector('chat-message-versions')!.textContent).toContain('2 of 3');
    expect(announcements(root)).toContain('That version cannot be shown.');
  });

  it('disables the switcher during a run', () => {
    const { agent, userRow, render } = versioned();
    agent.status.set('running');
    render();
    const buttons = Array.from(userRow('u2')!.querySelectorAll<HTMLButtonElement>('chat-message-versions button'));
    expect(buttons).toHaveLength(2);
    expect(buttons.every((button) => button.disabled)).toBe(true);
  });

  it('announces the version when the selected version shows a user message with another id', async () => {
    const { root, userRow, render } = versioned((fake) => {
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
    userRow('u2')!.querySelector<HTMLButtonElement>('button[aria-label="Previous version"]')!.click();
    await settle();
    await settle();
    render();

    expect(userRow('u2-v1')!.querySelector('chat-message-versions')!.textContent).toContain('1 of 3');
    expect(announcements(root)).toContain('Showing version 1 of 3');
  });

  it('announces the same remounted version again when it is selected twice', async () => {
    let n = 0;
    const { fixture, root, render } = setup({
      commands: ['edit', 'selectVersion'],
      versions: { u2: { index: 1, count: 3 } },
      onSelectVersion: (fake) => {
        // Each selection shows a user message with a fresh id.
        const id = `u2-v${++n}`;
        fake.set({ messages: [...conversation().slice(0, 2), { id, role: 'user', content: `Version ${n}` }] });
        fake.setVersions({ [id]: { index: 0, count: 3 } });
      },
    });
    fixture.componentInstance.onSelectVersion('u2', 0);
    await settle();
    await settle();
    render();
    expect(announcements(root)).toContain('Showing version 1 of 3');

    fixture.componentInstance.onSelectVersion('u2-v1', 0);
    await Promise.resolve();
    await Promise.resolve();
    render();
    // Cleared first, so a live region reads the repeated text again.
    expect(announcements(root)).not.toContain('Showing version 1 of 3');
    await settle();
    render();
    expect(announcements(root)).toContain('Showing version 1 of 3');
  });

  it('emits branchChange with the agent branch when it changes, not on mount', async () => {
    const { agent, fixture, userRow, render } = versioned((fake) => {
      fake.set({ branch: 'branch-2' });
      fake.setVersions({ u2: { index: 2, count: 3 } });
    });
    const branches: (string | undefined)[] = [];
    fixture.componentInstance.branchChange.subscribe((branch) => branches.push(branch));
    render();
    expect(branches).toEqual([]);

    userRow('u2')!.querySelector<HTMLButtonElement>('button[aria-label="Next version"]')!.click();
    await Promise.resolve();
    await Promise.resolve();
    render();
    expect(agent.branch()).toBe('branch-2');
    expect(branches).toEqual(['branch-2']);
    expect(userRow('u2')!.querySelector('chat-message-versions')!.textContent).toContain('3 of 3');

    agent.branch.set(undefined);
    render();
    expect(branches).toEqual(['branch-2', undefined]);
  });
});

describe('ChatComponent — focus after switching versions', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [ChatComponent] }));
  afterEach(() => document.body.replaceChildren());

  const button = (row: HTMLElement | null, name: string) =>
    row!.querySelector<HTMLButtonElement>(`chat-message-versions button[aria-label="${name}"]`)!;
  const sameMessage = (fake: { versionSelections: readonly { index: number }[]; setVersions: (v: never) => void }) =>
    fake.setVersions({ u2: { index: fake.versionSelections.at(-1)!.index, count: 3 } } as never);

  it('moves focus to the new switcher when the version shows another user message', async () => {
    const { userRow, render } = setup({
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
    const previous = button(userRow('u2'), 'Previous version');
    previous.focus();
    previous.click();
    await settle();
    render();
    await settle();
    // The first version has no previous one, so focus takes the other button.
    expect(document.activeElement).toBe(button(userRow('u2-v1'), 'Next version'));
  });

  it('keeps focus in the switcher when the clicked button reaches the end', async () => {
    const { userRow, render } = setup({
      commands: ['edit', 'selectVersion'],
      versions: { u2: { index: 1, count: 3 } },
      onSelectVersion: (fake) => sameMessage(fake as never),
    });
    const next = button(userRow('u2'), 'Next version');
    next.focus();
    next.click();
    await settle();
    render();
    await settle();
    expect(next.disabled).toBe(true);
    expect(document.activeElement).toBe(button(userRow('u2'), 'Previous version'));
  });

  it('keeps focus on the clicked button while it can still be used', async () => {
    const { userRow, render } = setup({
      commands: ['edit', 'selectVersion'],
      versions: { u2: { index: 2, count: 3 } },
      onSelectVersion: (fake) => sameMessage(fake as never),
    });
    const previous = button(userRow('u2'), 'Previous version');
    previous.focus();
    previous.click();
    await settle();
    render();
    await settle();
    expect(userRow('u2')!.textContent).toContain('2 of 3');
    expect(document.activeElement).toBe(previous);
  });
});
