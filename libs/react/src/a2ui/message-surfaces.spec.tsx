import { basicCatalogId, type RuntimeOptions } from '@threadplane/a2ui';
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
  type MockInstance,
} from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type Message,
} from '@threadplane/core';
import { createMessageContent } from '@threadplane/content/messages';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { Chat, MessageList, type MessageGenerativeUi } from '../chat/index';
import { a2uiMessageReports } from '../devtools/a2ui-message-reports';
import { A2uiMessageSurfaces, type A2uiMessageContent } from './index';
import { describeA2uiMessage } from './message-report.js';

// Spied through, so that one test can make the inspection throw.
vi.mock('./message-report.js', { spy: true });

const clearReports = () => {
  for (const { key } of a2uiMessageReports.getSnapshot())
    a2uiMessageReports.remove(key);
};
// The component reports in development; the specs read the lines off these spies.
let error: MockInstance<typeof console.error>;
let warn: MockInstance<typeof console.warn>;
function spyOnConsole() {
  beforeEach(() => {
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    error.mockRestore();
    warn.mockRestore();
  });
}
beforeEach(clearReports);
afterEach(cleanup);

/** For a test whose message is broken on purpose: silences the console method its finding prints to. */
function expectFindings(method: 'error' | 'warn') {
  const spy = vi.spyOn(console, method).mockImplementation(() => undefined);
  onTestFinished(() => spy.mockRestore());
  return (...expected: string[]) => {
    for (const line of expected) expect(spy).toHaveBeenCalledWith(line);
    for (const [line] of spy.mock.calls)
      expect(line).toMatch(/^\[threadplane\] /);
  };
}

const line = (value: object) =>
  JSON.stringify({ version: '1.0', ...value }) + '\n';
const CREATE = line({
  version: '1.0',
  createSurface: { catalogId: basicCatalogId, surfaceId: 'trip' },
});
const COMPONENTS = line({
  version: '1.0',
  updateComponents: {
    surfaceId: 'trip',
    components: [
      { id: 'root', component: 'Column', children: ['title', 'guest', 'book'] },
      { id: 'title', component: 'Text', text: { '@path': '/title' } },
      {
        id: 'guest',
        component: 'TextField',
        label: 'Guest',
        value: { '@path': '/guest' },
      },
      {
        id: 'book',
        component: 'Button',
        child: 'label',
        action: { event: { name: 'book' } },
      },
      { id: 'label', component: 'Text', text: 'Book' },
    ],
  },
});
const title = (value: string) =>
  line({
    version: '1.0',
    updateDataModel: { surfaceId: 'trip', path: '/title', value },
  });
const SOURCE = '\n' + CREATE + COMPONENTS + title('Lyon trip');
const SKELETON = <p role="status">Building UI…</p>;

const content = (
  source: string,
  streaming = true,
  messageId = 'a'
): A2uiMessageContent => ({
  messageId,
  source,
  streaming,
  skeleton: SKELETON,
});
const surfaceIds = (container: HTMLElement) =>
  [...container.querySelectorAll('.a2ui-surface')].map((node) =>
    node.getAttribute('data-surface-id')
  );

it('keeps edits across equivalent options and never replays RPC in StrictMode or history', () => {
  const expectWarnings = expectFindings('warn');
  const run = vi.fn(() => 6);
  const send = vi.fn();
  const runtime = {
    send,
    rendererFunctions: [
      {
        catalogId: 'example.tools',
        name: 'double',
        allowedCallers: 'agentOnly' as const,
        acceptArgs: () => true,
        acceptResult: () => true,
        run,
      },
    ],
  };
  const request = {
    version: '1.0',
    callRendererFunction: {
      functionCallId: 'once',
      callFunction: {
        catalogId: 'example.tools',
        '@call': 'double',
        args: { n: 3 },
      },
    },
  };
  const ui = (streaming: boolean) => (
    <StrictMode>
      <A2uiMessageSurfaces
        content={content(SOURCE + line(request), streaming)}
        runtime={{ ...runtime }}
      />
    </StrictMode>
  );
  const view = render(ui(true));
  fireEvent.change(view.getByLabelText('Guest'), { target: { value: 'Ada' } });
  view.rerender(ui(false));
  expect((view.getByLabelText('Guest') as HTMLInputElement).value).toBe('Ada');
  view.unmount();
  expect(render(ui(false)).getByRole('button')).toBeTruthy();
  expect(run).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  expectWarnings(
    '[threadplane] A2UI message: Line 4 is a function call or response. A chat message never runs these, so the frame is ignored.'
  );
});

describe('A2uiMessageSurfaces', () => {
  it('shows the skeleton while streaming until a surface is live', () => {
    const view = render(<A2uiMessageSurfaces content={content(CREATE)} />);
    expect(view.getByRole('status').textContent).toBe('Building UI…');
    // An unfinished line is not read.
    view.rerender(
      <A2uiMessageSurfaces
        content={content(CREATE + COMPONENTS.slice(0, -1))}
      />
    );
    expect(view.queryByRole('status')).not.toBeNull();
    expect(surfaceIds(view.container)).toEqual([]);
    view.rerender(
      <A2uiMessageSurfaces content={content(CREATE + COMPONENTS)} />
    );
    expect(surfaceIds(view.container)).toEqual(['trip']);
    // The surface is live; only its Text bound to /title waits for the data model.
    expect(view.queryByRole('status')).toBeNull();
    view.rerender(
      <A2uiMessageSurfaces
        content={content(CREATE + COMPONENTS + title('Lyon'))}
      />
    );
    expect(view.queryByRole('status')).toBeNull();
    expect(view.container.textContent).toContain('Lyon');
  });

  it('renders nothing for a finished message with no surface', () => {
    const expectErrors = expectFindings('error');
    const view = render(
      <A2uiMessageSurfaces content={content(CREATE, false)} />
    );
    expect(view.container.innerHTML).toBe('');
    expectErrors(
      '[threadplane] A2UI surface "trip" not drawn: Surface "trip" has no component with the id "root", so nothing is drawn.'
    );
  });

  it('keeps an edit across later lines and drops it when the source is replaced', () => {
    const view = render(
      <StrictMode>
        <A2uiMessageSurfaces content={content('\n' + CREATE + COMPONENTS)} />
      </StrictMode>
    );
    fireEvent.change(view.getByLabelText('Guest'), {
      target: { value: 'Ada' },
    });
    expect((view.getByLabelText('Guest') as HTMLInputElement).value).toBe(
      'Ada'
    );
    view.rerender(
      <StrictMode>
        <A2uiMessageSurfaces content={content(SOURCE)} />
      </StrictMode>
    );
    expect(view.container.textContent).toContain('Lyon trip');
    expect((view.getByLabelText('Guest') as HTMLInputElement).value).toBe(
      'Ada'
    );
    view.rerender(
      <StrictMode>
        <A2uiMessageSurfaces
          content={content(CREATE + COMPONENTS + title('Nice trip'))}
        />
      </StrictMode>
    );
    expect(view.container.textContent).toContain('Nice trip');
    expect((view.getByLabelText('Guest') as HTMLInputElement).value).toBe('');
  });

  it.each(['onAction', 'send'])(
    'holds async %s through settlement and releases on rejection',
    async (channel) => {
      let fail!: (reason: Error) => void;
      const submit = vi.fn().mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            fail = reject;
          })
      );
      const props =
        channel === 'send'
          ? { runtime: { send: submit } }
          : { onAction: submit };
      const view = render(
        <StrictMode>
          <A2uiMessageSurfaces content={content(SOURCE, false)} {...props} />
        </StrictMode>
      );
      const button = view.getByRole('button', { name: 'Book' });
      fireEvent.click(button);
      fireEvent.click(button);
      expect(submit).toHaveBeenCalledTimes(1);
      expect(button.closest('[inert][aria-busy="true"]')).not.toBeNull();
      await act(async () => fail(new Error('offline')));
      expect(button.closest('[inert]')).toBeNull();
      fireEvent.click(button);
      expect(submit).toHaveBeenCalledTimes(2);
    }
  );

  it('does not transfer a pending submission to a replacement message', async () => {
    let finish!: () => void;
    const submit = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          })
      )
      .mockImplementationOnce(() => new Promise(() => undefined));
    const ui = (id: string) => (
      <A2uiMessageSurfaces
        content={content(SOURCE, false, id)}
        onAction={submit}
      />
    );
    const view = render(ui('a'));
    fireEvent.click(view.getByRole('button'));
    view.rerender(ui('b'));
    const button = view.getByRole('button');
    fireEvent.click(button);
    await act(async () => finish());
    fireEvent.click(button);
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('starts over for another message with the same source', () => {
    const view = render(
      <A2uiMessageSurfaces content={content(SOURCE, false, 'a')} />
    );
    fireEvent.change(view.getByLabelText('Guest'), {
      target: { value: 'Ada' },
    });
    view.rerender(
      <A2uiMessageSurfaces content={content(SOURCE, false, 'a')} />
    );
    expect((view.getByLabelText('Guest') as HTMLInputElement).value).toBe(
      'Ada'
    );
    view.rerender(
      <A2uiMessageSurfaces content={content(SOURCE, false, 'b')} />
    );
    expect((view.getByLabelText('Guest') as HTMLInputElement).value).toBe('');
  });

  it('renders every live surface in order and removes a deleted one', () => {
    const second =
      line({ createSurface: { catalogId: basicCatalogId, surfaceId: 'map' } }) +
      line({
        updateComponents: {
          surfaceId: 'map',
          components: [{ id: 'root', component: 'Text', text: 'Map' }],
        },
      });
    const view = render(
      <A2uiMessageSurfaces
        content={content(SOURCE + second)}
        className="mine"
      />
    );
    expect(surfaceIds(view.container)).toEqual(['trip', 'map']);
    expect(view.container.querySelectorAll('.a2ui-surface.mine')).toHaveLength(
      2
    );
    view.rerender(
      <A2uiMessageSurfaces
        content={content(
          SOURCE + second + line({ deleteSurface: { surfaceId: 'trip' } })
        )}
      />
    );
    expect(surfaceIds(view.container)).toEqual(['map']);
  });

  it('blocks unsupported or unversioned frames instead of applying later actions', () => {
    const expectErrors = expectFindings('error');
    for (const version of ['v0.9', 'v0.9.1', undefined]) {
      const view = render(
        <A2uiMessageSurfaces
          content={content(
            line({
              version,
              createSurface: { catalogId: basicCatalogId, surfaceId: 's' },
            }) + SOURCE,
            false
          )}
        />
      );
      expect(view.getByRole('status').textContent).toContain('unavailable');
      expect(view.queryByRole('button')).toBeNull();
      cleanup();
    }
    expectErrors(
      '[threadplane] A2UI message not drawn: line 1, /: Invalid A2UI 1.0 frame. Check the operation and required fields.'
    );
  });

  it('renders a finished surface on the server', () => {
    const html = renderToString(
      <A2uiMessageSurfaces content={content(SOURCE, false)} />
    );
    expect(html).toContain('data-surface-id="trip"');
    expect(html).toContain('Lyon trip');
  });
});

describe('A2UI surfaces in the transcript', () => {
  it('hydrates a restored Chat form, retains edits through later lines and submits once', async () => {
    const fake = createFakeAgentSession();
    const message = (source: string, done = false): Message => ({
      id: 'booking',
      role: 'assistant',
      content: '---a2ui_JSON---' + source,
      delivery: done
        ? completeDelivery('g', 'success')
        : streamingDelivery('g'),
    });
    const restored = SOURCE + line({
      updateDataModel: { surfaceId: 'trip', path: '/guest', value: 'Grace' },
    });
    fake.set({ messages: [message(restored)] });
    const generativeUi: MessageGenerativeUi = {
      renderA2ui: (content) => (
        <A2uiMessageSurfaces
          content={content}
          onAction={(action) => fake.session.submit(JSON.stringify(action))}
        />
      ),
    };
    const chat = (
      <StrictMode>
        <Chat session={fake.session} generativeUi={generativeUi} />
      </StrictMode>
    );
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(chat);
    // The server snapshot is read-only. The live runtime owns a new generation.
    const serverField = container.querySelector<HTMLInputElement>('.a2ui-surface input');
    expect(serverField?.readOnly).toBe(true);
    expect(serverField?.value).toBe('Grace');
    const recover = vi.fn();
    const view = render(chat, {
      container,
      hydrate: true,
      onRecoverableError: recover,
    });
    const guest = view.getByLabelText('Guest') as HTMLInputElement;
    expect(guest.readOnly).toBe(false);
    expect(guest.value).toBe('Grace');
    expect(recover).not.toHaveBeenCalled();
    expect(fake.submits).toHaveLength(0);
    fireEvent.change(guest, { target: { value: 'Ada' } });
    act(() =>
      fake.set({ messages: [message(restored + title('New itinerary'), true)] })
    );
    expect(view.container.textContent).toContain('New itinerary');
    expect(view.getByLabelText('Guest')).toBe(guest);
    expect(guest.value).toBe('Ada');
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Book' }));
    });
    expect(fake.submits).toHaveLength(1);
    expect(recover).not.toHaveBeenCalled();
  });
  it('renders a message carrying A2UI as a surface, with the skeleton until it is live', () => {
    const onAction = vi.fn();
    const generativeUi: MessageGenerativeUi = {
      renderA2ui: (a2ui) => (
        <A2uiMessageSurfaces content={a2ui} onAction={onAction} />
      ),
    };
    const CONTENT = '---a2ui_JSON---' + SOURCE;
    const projector = createMessageContent();
    const at = (length: number, streaming = true) => {
      const message: Message = {
        id: 'a',
        role: 'assistant',
        content: CONTENT.slice(0, length),
        delivery: streaming
          ? streamingDelivery('g')
          : completeDelivery('g', 'success'),
      };
      return projector.project({
        status: 'idle',
        messages: [message],
        toolCalls: [],
      });
    };
    // The surface exists only once its root component has arrived.
    const view = render(
      <MessageList
        rows={at(CONTENT.indexOf('updateComponents'))}
        generativeUi={generativeUi}
      />
    );
    expect(view.getByRole('status').textContent).toBe('Building UI…');
    expect(view.container.querySelector('.a2ui-surface')).toBeNull();

    view.rerender(
      <MessageList
        rows={at(CONTENT.length, false)}
        generativeUi={generativeUi}
      />
    );
    expect(view.queryByRole('status')).toBeNull();
    const surface = view.container.querySelector(
      '.tp-chat-message__body .tp-chat-generative-ui .a2ui-surface'
    ) as HTMLElement;
    expect(surface.getAttribute('data-surface-id')).toBe('trip');
    expect(surface.textContent).toContain('Lyon trip');
    expect(view.container.textContent).not.toContain('createSurface');

    const rows = at(CONTENT.length, false);
    view.rerender(
      <MessageList rows={rows} generativeUi={generativeUi} running />
    );
    const button = view.getByRole('button', { name: 'Book' });
    expect(button.closest('[inert]')).not.toBeNull();
    fireEvent.click(button);
    expect(onAction).not.toHaveBeenCalled();
    view.rerender(<MessageList rows={rows} generativeUi={generativeUi} />);
    fireEvent.click(view.getByRole('button', { name: 'Book' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0][0]).toMatchObject({
      action: { name: 'book', surfaceId: 'trip', sourceComponentId: 'book' },
    });
  });
});

const text = (id: string, value: unknown) =>
  line({ createSurface: { catalogId: basicCatalogId, surfaceId: id } }) +
  line({
    updateComponents: {
      surfaceId: id,
      components: [{ id: 'root', component: 'Text', text: value }],
    },
  });
const lines = (...components: object[]) =>
  line({ createSurface: { catalogId: basicCatalogId, surfaceId: 's' } }) +
  line({ updateComponents: { surfaceId: 's', components } });
const column = (...children: string[]) => ({
  id: 'root',
  component: 'Column',
  children,
});
const BAD = lines(column('t'), {
  id: 't',
  component: 'Text',
  text: 'x',
  foo: 1,
});
const BAD_LINE = `[threadplane] A2UI message not drawn: line 2, /updateComponents/components/1/foo ("t"): Validation failed for component 'Text' (t): root: Unrecognized key(s) in object: 'foo'`;

describe('A2uiMessageSurfaces development findings', () => {
  spyOnConsole();
  interface Inputs {
    source: string;
    streaming?: boolean;
    messageId?: string;
    runtime?: RuntimeOptions;
  }
  const element = ({
    source,
    streaming = false,
    messageId,
    runtime,
  }: Inputs) => (
    <A2uiMessageSurfaces
      content={{ source, streaming, messageId }}
      runtime={runtime}
    />
  );
  function create(inputs: Inputs) {
    let current = inputs;
    const view = render(element(current));
    const set = (next: Partial<Inputs>) => {
      current = { ...current, ...next };
      view.rerender(element(current));
    };
    return { view, set };
  }
  const reports = () => a2uiMessageReports.getSnapshot();

  it('prints why a message was not drawn, once, and records it', () => {
    const { set } = create({ source: BAD });
    set({});
    set({ runtime: {} });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(BAD_LINE);
    expect(warn).not.toHaveBeenCalled();
    const [report] = reports();
    expect(report).toMatchObject({
      label: 'A2UI message',
      status: 'checked',
      omitted: 0,
    });
    expect(report.findings).toMatchObject([
      { severity: 'error', code: 'VALIDATION_FAILED', line: 2 },
    ]);
    expect(
      report.findings[0].source?.startsWith(
        '{"version":"1.0","updateComponents"'
      )
    ).toBe(true);
  });

  it('does not repeat the same source, and writes its report again', () => {
    const { set } = create({ source: BAD });
    set({ streaming: true });
    set({ streaming: false });
    expect(error).toHaveBeenCalledTimes(1);
    expect(reports()).toMatchObject([
      { status: 'checked', findings: [{ code: 'VALIDATION_FAILED' }] },
    ]);
  });

  it('counts lines after the marker when the text still has it', () => {
    create({ source: '\n---a2ui_JSON---\n' + BAD });
    expect(error).toHaveBeenCalledWith(BAD_LINE);
    expect(reports()[0].findings[0].source).toBe(BAD.split('\n')[1]);
  });

  it('warns about a child that no message defines', () => {
    create({ source: lines(column('missing')) });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      '[threadplane] A2UI surface "s": "root" refers to "missing", which no message defines.'
    );
    expect(error).not.toHaveBeenCalled();
  });

  it('names the surface that is not drawn, and a message that leaves none', () => {
    create({ source: lines({ id: 't', component: 'Text', text: 'x' }) });
    expect(error).toHaveBeenCalledWith(
      '[threadplane] A2UI surface "s" not drawn: Surface "s" has no component with the id "root", so nothing is drawn.'
    );
    create({ source: '' });
    expect(error).toHaveBeenCalledWith(
      '[threadplane] A2UI message not drawn: The message leaves no surface, so nothing is drawn.'
    );
  });

  it('prints nothing while streaming, then records a clean message', () => {
    const { set } = create({ streaming: true, source: text('s', 'Hello') });
    expect(reports()).toMatchObject([
      { status: 'streaming', findings: [], omitted: 0 },
    ]);
    set({ streaming: false });
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(reports()).toMatchObject([{ status: 'checked', findings: [] }]);
  });

  it('prints a rejection at once while still streaming', () => {
    create({ streaming: true, source: BAD });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(BAD_LINE);
    expect(reports()[0].status).toBe('checked');
  });

  it('inspects again when the source changes', () => {
    const { set } = create({ source: text('s', 'Hello') });
    set({ source: BAD });
    expect(error).toHaveBeenCalledTimes(1);
    expect(reports()).toHaveLength(1);
    expect(reports()[0].findings).toHaveLength(1);
  });

  it('does not take the last source’s rejection for a replacement', () => {
    const { set } = create({ streaming: true, source: BAD });
    set({ source: text('s', 'Hello').slice(0, -20) });
    expect(error).toHaveBeenCalledTimes(1);
    expect(reports()).toMatchObject([{ status: 'streaming', findings: [] }]);
  });

  it('labels the report with the message ID', () => {
    create({ messageId: 'm7', source: text('s', 'Hello') });
    expect(reports()[0].label).toBe('Message m7');
  });

  it('relabels its report when the message ID changes, without printing again', () => {
    const { set } = create({ messageId: 'draft', source: BAD });
    create({ source: text('s', 'Hello') });
    const [{ key }] = reports();
    set({ messageId: 'saved' });
    expect(error).toHaveBeenCalledTimes(1);
    expect(reports()).toHaveLength(2);
    expect(reports()[0]).toMatchObject({
      key,
      label: 'Message saved',
      findings: [{ code: 'VALIDATION_FAILED' }],
    });
  });

  it('removes its report when unmounted', () => {
    const { view } = create({ source: BAD });
    create({ source: text('s', 'Hello') });
    expect(reports()).toHaveLength(2);
    view.unmount();
    expect(reports()).toMatchObject([{ findings: [] }]);
  });

  it('cuts a long offending line to 500 characters', () => {
    const source = lines(column('t'), {
      id: 't',
      component: 'Text',
      text: 'x'.repeat(600),
      foo: 1,
    });
    create({ source });
    expect(reports()[0].findings[0].source).toBe(
      source.split('\n')[1].slice(0, 500)
    );
  });

  it.each([
    [60, '10 more findings not shown.'],
    [51, '1 more finding not shown.'],
  ])(
    'prints and records the first 50 of %i findings, then counts the rest',
    (count, closing) => {
      const spare = Array.from({ length: count }, (_, index) => ({
        id: `spare${index}`,
        component: 'Text',
        text: 'x',
      }));
      create({
        source: lines({ id: 'root', component: 'Text', text: 'x' }, ...spare),
      });
      const [report] = reports();
      expect(report.findings).toHaveLength(50);
      expect(report.omitted).toBe(count - 50);
      expect(warn).toHaveBeenCalledTimes(51);
      expect(warn).toHaveBeenLastCalledWith(
        `[threadplane] A2UI message: ${closing}`
      );
    }
  );

  it('prints a rejection once while its message keeps streaming', () => {
    let source = BAD;
    const { set } = create({ streaming: true, source });
    for (let chunk = 0; chunk < 5; chunk++)
      set({ source: (source += '{"version":') });
    set({ streaming: false });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(BAD_LINE);
    expect(reports()).toMatchObject([
      { status: 'checked', findings: [{ code: 'VALIDATION_FAILED' }] },
    ]);
  });

  it('inspects again when an unfinished rejected line completes', () => {
    const source = text('s', 'Hello');
    const { view, set } = create({ source: source.slice(0, -20) });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      '[threadplane] A2UI message not drawn: line 2, /: The line is not valid JSON.'
    );
    set({ source });
    expect(view.container.textContent).toContain('Hello');
    expect(error).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
    expect(reports()).toMatchObject([{ status: 'checked', findings: [] }]);
  });

  it('prints what is wrong with the line once it completes', () => {
    const { set } = create({ source: BAD.slice(0, -20) });
    set({ source: BAD });
    expect(error).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenLastCalledWith(BAD_LINE);
    expect(reports()).toMatchObject([
      { findings: [{ code: 'VALIDATION_FAILED' }] },
    ]);
  });

  it('inspects a source that does not extend the rejected one', () => {
    const { set } = create({ streaming: true, source: BAD });
    set({ source: '{not json}\n' });
    expect(error).toHaveBeenCalledTimes(2);
    expect(reports()).toMatchObject([
      { status: 'checked', findings: [{ code: 'INVALID_FRAME' }] },
    ]);
  });

  it('inspects a clean message again when its source grows', () => {
    const source = text('s', 'Hello');
    const { set } = create({ source });
    set({ source: source + '{not json}\n' });
    expect(error).toHaveBeenCalledTimes(1);
    expect(reports()).toMatchObject([
      { findings: [{ code: 'INVALID_FRAME' }] },
    ]);
  });

  it('inspects again when a missing catalog is registered', () => {
    const catalogId = 'https://example.com/late.json';
    const source = [
      {
        createSurface: {
          surfaceId: 's',
          catalogId,
          components: [
            {
              id: 'root',
              component: 'Text',
              text: 'Hello',
              '@catalogId': basicCatalogId,
            },
          ],
        },
      },
    ]
      .map((frame) => JSON.stringify({ version: '1.0', ...frame }) + '\n')
      .join('');
    const { view, set } = create({ source });
    expect(error).toHaveBeenCalledTimes(1);
    expect(reports()).toMatchObject([
      { findings: [{ code: 'CATALOG_NOT_FOUND' }] },
    ]);
    set({
      runtime: {
        catalogs: [
          {
            catalogId,
            protocolVersion: '1.0',
            components: {},
          },
        ],
      },
    });
    expect(view.container.textContent).toContain('Hello');
    expect(reports()).toMatchObject([{ status: 'checked', findings: [] }]);
    expect(error).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('does not inspect again for new options with the same values', () => {
    const catalogs: never[] = [];
    const send = () => undefined;
    const { set } = create({
      source: BAD,
      runtime: { catalogs, send },
    });
    const [{ findings }] = reports();
    set({ runtime: { catalogs, send: () => undefined } });
    // An inspection would make new findings.
    expect(reports()[0].findings).toBe(findings);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('prints the findings that an options change brings', () => {
    const { set } = create({
      source: lines(column('c'), { id: 'c', component: 'LineChart' }),
      runtime: { renderFallbacks: true },
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
    set({ runtime: { renderFallbacks: false } });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    expect(reports()).toMatchObject([{ findings: [{ severity: 'error' }] }]);
  });

  it('inspects a grown rejected message under new options, without repeating its lines', () => {
    const { set } = create({ streaming: true, source: BAD });
    const [{ findings }] = reports();
    set({ source: BAD + '{"version":', runtime: { renderFallbacks: false } });
    expect(reports()[0].findings).not.toBe(findings);
    expect(reports()[0].findings).toEqual(findings);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('lists errors first, so that the cut to 50 keeps them', () => {
    const spare = Array.from({ length: 60 }, (_, index) => ({
      id: `spare${index}`,
      component: 'Text',
      text: 'x',
    }));
    create({
      source:
        lines({ id: 'root', component: 'Text', text: 'x' }, ...spare) +
        JSON.stringify({
          version: '1.0',
          createSurface: { catalogId: basicCatalogId, surfaceId: 'empty' },
        }) +
        '\n',
    });
    const [report] = reports();
    expect(report.findings).toHaveLength(50);
    expect(report.omitted).toBe(11);
    expect(report.findings[0]).toMatchObject({
      severity: 'error',
      code: 'NO_ROOT',
      surfaceId: 'empty',
    });
    expect(
      report.findings.slice(1).map((finding) => finding.componentId)
    ).toEqual(spare.slice(0, 49).map(({ id }) => id));
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('changes the record once while a message streams', () => {
    const source = text('s', 'Hello');
    const { set } = create({ streaming: true, source: source.slice(0, 10) });
    const before = reports();
    expect(before).toMatchObject([{ status: 'streaming' }]);
    for (let end = 20; end < 60; end += 10)
      set({ source: source.slice(0, end) });
    expect(reports()).toBe(before);
    set({ streaming: false, source });
    expect(reports()).toMatchObject([{ status: 'checked' }]);
  });

  it('keeps the record when new runtime options hold the same values', () => {
    const { set } = create({ source: BAD });
    const before = reports();
    expect(before).toMatchObject([{ status: 'checked' }]);
    set({ runtime: {} });
    set({ runtime: {} });
    expect(reports()).toBe(before);
    set({ messageId: 'm9' });
    expect(reports()).toMatchObject([{ label: 'Message m9' }]);
  });

  it('says once that a message has too many components, and drops its entry', () => {
    const { set } = create({ streaming: true, source: '' });
    expect(reports()).toMatchObject([{ status: 'streaming' }]);
    // The refused first line keeps the chat from drawing the 501 components.
    let source =
      '{not json}\n' +
      lines(
        column(),
        ...Array.from({ length: 500 }, (_, index) => ({
          id: `t${index}`,
          component: 'Text',
          text: 'x',
        }))
      );
    set({ source });
    expect(reports()).toEqual([]);
    for (let chunk = 0; chunk < 5; chunk++) {
      set({ source: (source += '{"component":"Text"}\n') });
      expect(reports()).toEqual([]);
    }
    set({ streaming: false });
    expect(reports()).toEqual([]);
    expect(error).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      '[threadplane] A2UI message is too large to inspect in development (501 components).'
    );
  });

  it('keeps a message that is too large out of the record while it streams on', () => {
    const source =
      text('s', 'Hello') +
      JSON.stringify({
        version: '1.0',
        updateDataModel: {
          surfaceId: 's',
          value: { rows: Array(500).fill({ component: 1 }) },
        },
      }) +
      '\n';
    const { set } = create({ source });
    expect(warn).toHaveBeenCalledTimes(1);
    set({ streaming: true });
    expect(reports()).toEqual([]);
    set({ streaming: false });
    expect(reports()).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('inspects a long message with few components', () => {
    create({
      source: lines(
        column('a', 'missing'),
        { id: 'a', component: 'Text', text: 'x'.repeat(300_000) },
        { id: 'b', component: 'Text', text: 'x' }
      ),
    });
    expect(reports()).toMatchObject([
      {
        status: 'checked',
        findings: [
          { code: 'UNDEFINED_CHILD' },
          { code: 'UNATTACHED_COMPONENT' },
        ],
      },
    ]);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('drops its entry when the inspection itself throws', () => {
    vi.mocked(describeA2uiMessage).mockImplementationOnce(() => {
      throw Error('No second runtime');
    });
    const { view, set } = create({
      streaming: true,
      source: text('s', 'Hello'),
    });
    expect(reports()).toHaveLength(1);
    set({ streaming: false });
    expect(reports()).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      '[threadplane] A2UI message could not be inspected: No second runtime'
    );
    expect(view.container.textContent).toContain('Hello');
  });

  it('prints and records once under StrictMode', () => {
    render(
      <StrictMode>{element({ messageId: 'm1', source: BAD })}</StrictMode>
    );
    expect(error).toHaveBeenCalledTimes(1);
    expect(reports()).toHaveLength(1);
    expect(reports()[0].label).toBe('Message m1');
  });

  it('keeps one entry under StrictMode while streaming, and removes it', () => {
    const ui = (streaming: boolean, messageId = 'm1') => (
      <StrictMode>
        {element({ messageId, streaming, source: text('s', 'Hello') })}
      </StrictMode>
    );
    const view = render(ui(true));
    expect(reports()).toMatchObject([{ status: 'streaming' }]);
    view.rerender(ui(false));
    view.rerender(ui(false, 'm2'));
    expect(reports()).toMatchObject([
      { label: 'Message m2', status: 'checked' },
    ]);
    view.unmount();
    expect(reports()).toEqual([]);
  });

  it('keeps one entry per hydrated root', () => {
    const ui = element({ source: text('s', 'Hello') });
    const hydrate = () => {
      const container = document.body.appendChild(
        document.createElement('div')
      );
      container.innerHTML = renderToString(ui);
      return render(ui, { container, hydrate: true });
    };
    const first = hydrate();
    hydrate();
    expect(reports()).toHaveLength(2);
    const [, second] = reports();
    first.unmount();
    expect(reports()).toEqual([second]);
  });

  it('prints and records nothing on the server', () => {
    const html = renderToString(
      <StrictMode>{element({ source: BAD })}</StrictMode>
    );
    expect(html).toContain('unavailable');
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(reports()).toEqual([]);
  });
});

describe('A2uiMessageSurfaces in production', () => {
  spyOnConsole();
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('renders the message, and prints, inspects and records nothing', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    const { A2uiMessageSurfaces: Production } = await import(
      './message-surfaces.js'
    );
    const record = await import('../devtools/a2ui-message-reports.js');
    const report = await import('./message-report.js');
    vi.mocked(report.describeA2uiMessage).mockClear();
    const view = render(
      <>
        <Production
          content={content(
            text('s', 'Hello') + '{"version":"1.0"}\n',
            false,
            'bad'
          )}
        />
        <Production content={content(text('s', 'Drawn'), false, 'good')} />
      </>
    );
    expect(view.container.textContent).toContain('unavailable');
    expect(view.container.textContent).toContain('Drawn');
    expect(report.describeA2uiMessage).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(record.a2uiMessageReports.getSnapshot()).toEqual([]);
  });
});
