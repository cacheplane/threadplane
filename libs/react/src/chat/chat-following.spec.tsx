import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSession,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
import { Chat, type ChatProps } from './index';

let resized: (() => void)[] = [];
beforeEach(() => {
  resized = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized.push(callback);
      }
      observe = vi.fn();
      disconnect = vi.fn();
    }
  );
});
afterEach(() => {
  document.getSelection()?.removeAllRanges();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** jsdom reports :focus-visible false for programmatic focus; as from the keyboard. */
const fromKeyboard = () => {
  const { matches } = Element.prototype;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
    this: Element,
    selector: string
  ) {
    return selector === ':focus-visible'
      ? this === document.activeElement
      : matches.call(this, selector);
  });
};

const msg = (id: string, role: Message['role'], content = id): Message =>
  Object.freeze({
    id,
    role,
    content,
    delivery: completeDelivery(id, 'success'),
  }) as Message;
const reply = (content: string): Message =>
  Object.freeze({
    ...msg('a2', 'assistant', content),
    delivery: streamingDelivery('g'),
  }) as Message;
const history = [msg('u1', 'user'), msg('a1', 'assistant')];

/** A 200 px transcript over 1,000 px of content, pinned to its end at 800. */
function open(
  initial: Partial<AgentSnapshot> = {},
  extra: Partial<AgentSession> = {},
  props: Partial<ChatProps> = {}
) {
  let snapshot = Object.freeze({
    status: 'idle',
    messages: history,
    toolCalls: [],
    ...initial,
  }) as AgentSnapshot;
  const listeners = new Set<() => void>();
  const session = {
    getSnapshot: () => snapshot,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    submit: vi.fn(async () => 'success'),
    stop: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    ...extra,
  } as unknown as AgentSession;
  const set = (next: Partial<AgentSnapshot>) => {
    snapshot = Object.freeze({ ...snapshot, ...next }) as AgentSnapshot;
    act(() => listeners.forEach((notify) => notify()));
  };
  const view = render(
    <Chat
      session={session}
      renderMessage={(row) => (
        <div>
          <p data-testid={row.id}>{row.message.content}</p>
          {row.id === 'a2' && (
            <>
              <input type="range" aria-label="Amount" />
              <button>Add one</button>
            </>
          )}
        </div>
      )}
      {...props}
    />
  );
  const region = view.getByRole('region', { name: 'Conversation' });
  let height = 1000;
  let top = 800;
  Object.defineProperties(region, {
    scrollHeight: { configurable: true, get: () => height },
    clientHeight: { configurable: true, get: () => 200 },
    scrollTop: {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = Math.min(value, height - 200);
      },
    },
  });
  fireEvent.scroll(region);
  return {
    view,
    region,
    session,
    set,
    top: () => top,
    /** The person scrolls with the wheel; the browser reports it afterwards. */
    scrollTo(value: number) {
      fireEvent.wheel(region, { deltaY: value - top });
      region.scrollTop = value;
      fireEvent.scroll(region);
    },
    /** The browser scrolls, as it does for focus or for content that moved. */
    browserScrollsTo(value: number) {
      region.scrollTop = value;
      fireEvent.scroll(region);
    },
    grow(by: number) {
      height += by;
      act(() => resized.forEach((callback) => callback()));
    },
    /** Content changes, and the browser moves the reader, with nothing reported yet. */
    shift(by: number, to: number) {
      height += by;
      top = to;
    },
    bubble: () => view.queryByRole('button', { name: /^Scroll to latest/ }),
    composer: () => view.getByRole('textbox') as HTMLTextAreaElement,
  };
}

/** A reply on its way, with a control in it. */
const streaming = () =>
  open({
    status: 'running',
    messages: [...history, msg('u2', 'user'), reply('One')],
  });

describe('Chat brings a new turn into view', () => {
  it('follows a message sent from the composer while scrolled up', () => {
    const chat = open(
      {},
      {
        submit: vi.fn(async (text: string) => {
          chat.set({
            status: 'running',
            messages: [...history, msg('u2', 'user', text)],
          });
          return 'success' as const;
        }) as unknown as AgentSession['submit'],
      }
    );
    chat.scrollTo(100);
    expect(chat.bubble()).toBeTruthy();
    fireEvent.change(chat.composer(), { target: { value: 'Next' } });
    fireEvent.keyDown(chat.composer(), { key: 'Enter' });
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).toBeNull();
    chat.grow(300);
    expect(chat.top()).toBe(1100);
  });

  it('follows a sent message whose whole reply arrives with it', () => {
    const chat = open(
      {},
      {
        submit: vi.fn(async (text: string) => {
          chat.set({
            messages: [...history, msg('u2', 'user', text), reply('Done')],
          });
          return 'success' as const;
        }) as unknown as AgentSession['submit'],
      }
    );
    chat.scrollTo(100);
    fireEvent.change(chat.composer(), { target: { value: 'Next' } });
    fireEvent.keyDown(chat.composer(), { key: 'Enter' });
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).toBeNull();
  });

  it('follows an answer regenerated in one step', () => {
    const chat = open(
      {},
      {
        regenerate: vi.fn(async () => {
          chat.set({ messages: [history[0], msg('a9', 'assistant')] });
          return 'success' as const;
        }),
      },
      { messageActions: true, renderMessage: undefined }
    );
    chat.scrollTo(100);
    fireEvent.click(chat.view.getByRole('button', { name: 'Regenerate' }));
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).toBeNull();
  });

  it('follows a message the app sends, also when the reply arrives with it', () => {
    const chat = open();
    chat.scrollTo(100);
    chat.set({
      status: 'running',
      messages: [...history, msg('u2', 'user'), reply('One')],
    });
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).toBeNull();
  });

  it('follows a run on the last prompt, as Retry starts', () => {
    const messages = [...history, msg('u2', 'user')];
    const chat = open({ messages });
    chat.scrollTo(100);
    chat.set({ status: 'running' });
    expect(chat.top()).toBe(800);
  });

  // AG-UI drops the answer as its run starts. LangGraph is running while it
  // looks for the checkpoint, and then sends the prompt again under a new id.
  it.each([
    [[{ status: 'running', messages: [history[0]] }]],
    [[{ status: 'running' }, { messages: [msg('again', 'user')] }]],
  ] as Partial<AgentSnapshot>[][][])(
    'follows a regenerated answer (%#)',
    (published) => {
      const regenerate = vi.fn(async () => 'success' as const);
      const chat = open(
        {},
        { regenerate },
        { messageActions: true, renderMessage: undefined }
      );
      chat.scrollTo(100);
      const button = chat.view.getByRole('button', { name: 'Regenerate' });
      fireEvent.pointerDown(button);
      button.focus();
      fireEvent.pointerUp(button);
      fireEvent.click(button);
      expect(regenerate).toHaveBeenCalledWith('a1');
      published.forEach(chat.set);
      expect(chat.top()).toBe(800);
      chat.grow(300);
      expect(chat.top()).toBe(1100);
      expect(chat.bubble()).toBeNull();
    }
  );

  it('starts another thread at its latest message', () => {
    const chat = open();
    chat.scrollTo(100);
    chat.set({ messages: [] });
    chat.set({ messages: [msg('u9', 'user'), msg('a9', 'assistant')] });
    expect(chat.top()).toBe(800);
  });

  it('leaves a reader alone when a reply, older history or a new id for the prompt arrives', () => {
    const messages = [...history, msg('u2', 'user')];
    const chat = open({ status: 'running', messages });
    chat.scrollTo(100);
    const older = [msg('u0', 'user'), ...messages];
    chat.set({ messages: older });
    const renamed = [...older.slice(0, -1), msg('server-u2', 'user')];
    chat.set({ messages: renamed });
    chat.set({ messages: [...renamed, reply('One')] });
    expect(chat.top()).toBe(100);
    expect(chat.bubble()).toBeTruthy();
  });

  it('leaves a reader at the version they switched to', () => {
    const messages = [...history, msg('u2', 'user'), msg('a2', 'assistant')];
    const chat = open({ messages });
    chat.scrollTo(100);
    chat.set({
      messages: [...messages, msg('u3', 'user'), msg('a3', 'assistant')],
    });
    expect(chat.top()).toBe(100);
    expect(chat.bubble()).toBeTruthy();
  });
});

describe('Chat leaves a control in use where it is', () => {
  it('does not take content that got shorter and then longer for a scroll up', () => {
    const chat = streaming();
    // A placeholder left and a taller block came, before the browser reported either.
    chat.shift(300, 780);
    fireEvent.scroll(chat.region);
    expect(chat.bubble()).toBeNull();
    expect(chat.top()).toBe(1100);
    chat.scrollTo(1090);
    expect(chat.bubble()).toBeTruthy();
  });

  it('lets a reader who came back to the end leave it again', () => {
    const chat = streaming();
    chat.scrollTo(100);
    chat.grow(1000);
    chat.scrollTo(1800);
    expect(chat.bubble()).toBeNull();
    chat.scrollTo(1500);
    expect(chat.top()).toBe(1500);
    expect(chat.bubble()).toBeTruthy();
  });

  it.each(['pressing', 'pressing and releasing', 'focusing'])(
    'stops following a streaming reply after %s a slider',
    (how) => {
      const chat = streaming();
      const slider = chat.view.getByRole('slider');
      if (how === 'focusing') slider.focus();
      else fireEvent.pointerDown(slider);
      if (how === 'pressing and releasing') fireEvent.pointerUp(document);
      chat.grow(300);
      chat.set({ messages: [...history, msg('u2', 'user'), reply('One two')] });
      expect(chat.top()).toBe(800);
      expect(chat.bubble()).toBeTruthy();
    }
  );

  it('keeps following until there is something below to follow', () => {
    const chat = streaming();
    fireEvent.pointerDown(chat.view.getByRole('button', { name: 'Add one' }));
    expect(chat.bubble()).toBeNull();
    chat.grow(32);
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).toBeNull();
    chat.grow(1);
    expect(chat.bubble()).toBeTruthy();
  });

  it('holds plain text only while it is pressed or selected', () => {
    const chat = streaming();
    const text = chat.view.getByTestId('a2');
    fireEvent.pointerDown(text);
    chat.grow(20);
    expect(chat.top()).toBe(800);
    fireEvent.pointerUp(text);
    chat.grow(20);
    expect(chat.top()).toBe(840);
    fireEvent.pointerDown(text);
    document.getSelection()?.selectAllChildren(text);
    fireEvent.pointerUp(text);
    chat.grow(100);
    expect(chat.top()).toBe(840);
    expect(chat.bubble()).toBeTruthy();
  });

  it('keeps the use of a pressed button that does not take focus, as in Safari', () => {
    const chat = streaming();
    const button = chat.view.getByRole('button', { name: 'Add one' });
    fireEvent.pointerDown(button);
    chat.region.focus();
    fireEvent.pointerUp(button);
    chat.grow(300);
    expect(chat.top()).toBe(800);
  });

  it('does not take a touch scroll that starts on a control for its use', () => {
    const chat = streaming();
    const slider = chat.view.getByRole('slider');
    fireEvent.pointerDown(slider);
    fireEvent.pointerCancel(slider);
    chat.grow(300);
    expect(chat.top()).toBe(1100);
  });

  it('keeps text a long press selected', () => {
    const chat = streaming();
    const text = chat.view.getByTestId('a2');
    fireEvent.pointerDown(text);
    fireEvent.pointerCancel(text);
    document.getSelection()?.selectAllChildren(text);
    chat.grow(300);
    expect(chat.top()).toBe(800);
  });

  it('follows again after the button, a scroll to the end or a new message', () => {
    const chat = streaming();
    const slider = chat.view.getByRole('slider');
    slider.focus();
    chat.grow(300);
    fireEvent.click(chat.bubble() as HTMLElement);
    expect(chat.top()).toBe(1100);
    chat.grow(100);
    expect(chat.top()).toBe(1200);

    slider.focus();
    chat.grow(100);
    expect(chat.top()).toBe(1200);
    chat.scrollTo(1300);
    expect(chat.bubble()).toBeNull();
    chat.grow(100);
    expect(chat.top()).toBe(1400);

    fireEvent.pointerDown(slider);
    fireEvent.pointerUp(slider);
    chat.grow(100);
    expect(chat.top()).toBe(1400);
    chat.set({ messages: [...history, msg('u2', 'user'), reply('One'), msg('u3', 'user')] });
    chat.grow(100);
    expect(chat.top()).toBe(1600);
    expect(chat.bubble()).toBeNull();
  });

  it('holds a focused control that the browser scrolls to the end', () => {
    const chat = streaming();
    chat.scrollTo(100);
    fireEvent.keyDown(chat.region, { key: 'Tab' });
    chat.view.getByRole('slider').focus();
    chat.browserScrollsTo(800);
    expect(chat.bubble()).toBeNull();
    chat.grow(300);
    expect(chat.top()).toBe(800);
    expect(chat.bubble()).toBeTruthy();
  });

  it.each(['pressed', 'focused'])(
    'holds a %s control when content above it grows',
    (how) => {
      const chat = streaming();
      const slider = chat.view.getByRole('slider');
      if (how === 'focused') {
        slider.focus();
        // It moves the slider, not the transcript.
        fireEvent.keyDown(slider, { key: 'End' });
      } else {
        fireEvent.pointerDown(slider);
        // The end of a flick that began before the press.
        fireEvent.wheel(chat.region, { deltaY: 4 });
      }
      chat.shift(120, 920);
      fireEvent.scroll(chat.region);
      chat.grow(300);
      expect(chat.top()).toBe(920);
      expect(chat.bubble()).toBeTruthy();
    }
  );

  it('follows again once the control is gone', () => {
    const chat = streaming();
    const button = chat.view.getByRole('button', { name: 'Add one' });
    fireEvent.pointerDown(button);
    fireEvent.pointerUp(button);
    button.remove();
    chat.grow(300);
    expect(chat.top()).toBe(1100);
    expect(chat.bubble()).toBeNull();
  });

  it('follows again after a scroll key or a touch scroll to the end', () => {
    const chat = streaming();
    const button = chat.view.getByRole('button', { name: 'Add one' });
    button.focus();
    chat.grow(300);
    fireEvent.keyDown(button, { key: 'End' });
    chat.browserScrollsTo(1100);
    chat.grow(300);
    expect(chat.top()).toBe(1400);

    const text = chat.view.getByTestId('a2');
    document.getSelection()?.selectAllChildren(text);
    fireEvent.pointerDown(text);
    fireEvent.pointerUp(text);
    chat.grow(300);
    expect(chat.top()).toBe(1400);
    fireEvent.pointerDown(text);
    fireEvent.pointerCancel(text);
    chat.browserScrollsTo(1700);
    chat.grow(300);
    expect(chat.top()).toBe(2000);
  });

  it('does not resume when shorter content moves the end to the reader', () => {
    const chat = streaming();
    chat.view.getByRole('slider').focus();
    chat.grow(100);
    chat.grow(-150);
    chat.browserScrollsTo(750);
    chat.grow(300);
    expect(chat.top()).toBe(750);
    expect(chat.bubble()).toBeTruthy();
  });

  it('never stops for the composer, and going to it ends the use of a control', () => {
    const chat = streaming();
    chat.view.getByRole('slider').focus();
    chat.composer().focus();
    chat.grow(300);
    expect(chat.top()).toBe(1100);
    fireEvent.pointerDown(chat.composer());
    chat.grow(300);
    expect(chat.top()).toBe(1400);
  });

  it('follows the run that a button in a message starts', () => {
    const chat = open({
      messages: [...history, msg('u2', 'user'), reply('Shall I?')],
    });
    const button = chat.view.getByRole('button', { name: 'Add one' });
    fireEvent.pointerDown(button);
    button.focus();
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    chat.set({ status: 'running' });
    chat.grow(300);
    expect(chat.top()).toBe(1100);
  });

  it.each(['pressed', 'focused'])(
    'holds a %s slider when a run starts by itself',
    (how) => {
      const chat = streaming();
      chat.set({ status: 'idle' });
      const slider = chat.view.getByRole('slider');
      if (how === 'pressed') fireEvent.pointerDown(slider);
      else slider.focus();
      chat.set({ status: 'running' });
      chat.grow(300);
      expect(chat.top()).toBe(800);
      expect(chat.bubble()).toBeTruthy();
    }
  );

  it('holds a button still pressed when a run starts by itself', () => {
    const chat = streaming();
    chat.set({ status: 'idle' });
    fireEvent.pointerDown(chat.view.getByRole('button', { name: 'Add one' }));
    chat.set({ status: 'running' });
    chat.grow(300);
    expect(chat.top()).toBe(800);
  });

  it('follows again, with no button to do so, once nothing is left below a held control', () => {
    const chat = streaming();
    chat.scrollTo(0);
    chat.view.getByRole('slider').focus();
    expect(chat.bubble()).toBeTruthy();
    // The whole transcript fits, so the browser has no scroll to report.
    chat.grow(-850);
    expect(chat.bubble()).toBeNull();
    chat.composer().focus();
    chat.grow(850);
    expect(chat.top()).toBe(800);
  });

  it('hides the button again when what is left below a held control would not be missed', () => {
    const chat = streaming();
    chat.view.getByRole('slider').focus();
    chat.grow(100);
    expect(chat.bubble()).toBeTruthy();
    chat.grow(-68);
    expect(chat.bubble()).toBeNull();
    expect(chat.top()).toBe(800);
    chat.grow(1);
    expect(chat.bubble()).toBeTruthy();
  });

  it('lays the button over the transcript, where it takes no height', () => {
    const chat = streaming();
    chat.scrollTo(100);
    const over = chat.bubble()?.parentElement;
    expect(over?.className).toBe('tp-chat-list__scroll-control');
    expect(over?.parentElement).toBe(chat.region);
    // Its press is no use of the transcript that would hold the scroll.
    fireEvent.pointerDown(chat.bubble() as HTMLElement);
    fireEvent.pointerUp(chat.bubble() as HTMLElement);
    fireEvent.click(chat.bubble() as HTMLElement);
    chat.grow(300);
    expect(chat.top()).toBe(1100);
    expect(chat.bubble()).toBeNull();
  });

  it('continues in the composer after a run that a button here started, and that took it away', () => {
    fromKeyboard();
    const chat = open({
      messages: [...history, msg('u2', 'user'), reply('Failed')],
    });
    chat.view.getByRole('button', { name: 'Add one' }).focus();
    chat.set({ status: 'running' });
    chat.set({ messages: [...history, msg('u2', 'user')] });
    chat.set({ status: 'idle' });
    expect(document.activeElement).toBe(chat.composer());
  });

  it.each(['left', 'stayed'])(
    'continues in the composer at the end of a run only when the focused control %s',
    (what) => {
      fromKeyboard();
      const chat = streaming();
      const slider = chat.view.getByRole('slider');
      slider.focus();
      chat.set({
        status: 'error',
        ...(what === 'left' && { messages: [...history, msg('u2', 'user')] }),
      });
      expect(document.activeElement).toBe(
        what === 'left' ? chat.composer() : slider
      );
    }
  );

  it.each(['the keyboard', 'a pointer'])(
    'hands on the focus of a Regenerate pressed from %s',
    (how) => {
      if (how === 'the keyboard') fromKeyboard();
      const chat = open(
        {},
        {
          regenerate: vi.fn(async () => {
            chat.set({ status: 'running', messages: [history[0]] });
            return 'success' as const;
          }),
        },
        { messageActions: true, renderMessage: undefined }
      );
      const button = chat.view.getByRole('button', { name: 'Regenerate' });
      button.focus();
      fireEvent.click(button);
      expect(document.activeElement).toBe(
        how === 'the keyboard' ? chat.composer() : document.body
      );
    }
  );

  it.each([
    ['Retry response', 'the keyboard'],
    ['Retry response', 'a pointer'],
    ['Check status', 'the keyboard'],
    ['Check status', 'a pointer'],
  ])('hands on the focus of a %s pressed from %s', (name, how) => {
    if (how === 'the keyboard') fromKeyboard();
    const failed = (message: string) => ({
      status: 'error' as const,
      error: {
        message,
        retryable: true,
        ...(name === 'Check status' && { recovery: 'check' as const }),
      } as AgentSnapshot['error'],
    });
    const command = vi.fn(async () => undefined);
    const chat = open(failed('Lost'), {
      retry: command,
      checkStatus: command,
    } as unknown as Partial<AgentSession>);
    const button = chat.view.getByRole('button', { name });
    button.focus();
    fireEvent.click(button);
    expect(command).toHaveBeenCalledTimes(1);
    // While the button is there, so is its focus.
    chat.set(failed('Still lost'));
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    chat.set({ status: 'running', error: undefined });
    expect(document.activeElement).toBe(
      how === 'the keyboard' ? chat.composer() : document.body
    );
  });

  it('does not stop for focus put back on a message', () => {
    const chat = streaming();
    const row = chat.view.getByTestId('u2');
    row.tabIndex = -1;
    row.focus();
    chat.grow(300);
    expect(chat.top()).toBe(1100);
  });
});
