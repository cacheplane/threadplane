import { basicCatalogId } from '@threadplane/a2ui';
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type Message,
} from '@threadplane/core';
import { createMessageContent } from '@threadplane/content/messages';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { Chat, MessageList, type MessageGenerativeUi } from '../chat/index';
import { A2uiMessageSurfaces, type A2uiMessageContent } from './index';

afterEach(cleanup);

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
    const view = render(
      <A2uiMessageSurfaces content={content(CREATE, false)} />
    );
    expect(view.container.innerHTML).toBe('');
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
