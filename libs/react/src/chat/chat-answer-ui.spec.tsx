import { StrictMode, useEffect } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSession,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
import { createMessageContent } from '@threadplane/content/messages';
import { createMessageParts } from '@threadplane/content/message-parts';
import {
  Chat,
  MessageList,
  type AnswerUiPartProps,
  type ChatProps,
  type MessageAnswerUi,
} from './index';

// The engine needs a worker. What it is handed, and when, is what counts here.
const engine = vi.hoisted(() => ({
  runs: [] as string[],
  props: [] as unknown[],
}));
vi.mock('@threadplane/answer-ui/react/chat', () => ({
  answerUi: () => ({
    render: (props: AnswerUiPartProps) => {
      engine.props.push(props);
      return <Program {...props} />;
    },
  }),
}));
function Program({ part, message }: AnswerUiPartProps) {
  const place = `${message.id}/${part.key}`;
  useEffect(() => {
    engine.runs.push(place);
  }, [place]);
  return <section data-block={place}>{part.phase}</section>;
}

beforeEach(() => {
  engine.runs.length = engine.props.length = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const SOURCE = 'function Answer() {\n  return (<text>Hi</text>)\n}';
const fence = (source = SOURCE) => '```answer-ui-v1\n' + source + '\n```';
const BLOCK = `Before.\n\n${fence()}\n\nAfter.`;
const OTHER = fence('function Other() {}');
const user = (id: string): Message => ({
  id,
  role: 'user',
  content: 'Question',
  delivery: completeDelivery(id, 'success'),
});
const done = (id: string, content = BLOCK): Message => ({
  id,
  role: 'assistant',
  content,
  delivery: completeDelivery(id, 'success'),
});
const writing = (id: string, content = BLOCK): Message => ({
  ...done(id, content),
  delivery: streamingDelivery(id),
});

function start(messages: readonly Message[], running = false) {
  const at = (list: readonly Message[], active: boolean): AgentSnapshot => ({
    status: active ? 'running' : 'idle',
    messages: list,
    toolCalls: [],
  });
  let current = at(messages, running);
  const listeners = new Set<() => void>();
  const session = {
    getSnapshot: () => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    submit: vi.fn(async () => undefined),
    stop: async () => undefined,
  } as unknown as AgentSession;
  return {
    session,
    show: (list: readonly Message[], active = false) =>
      act(() => {
        current = at(list, active);
        for (const listener of [...listeners]) listener();
      }),
  };
}

// Blocks in the first render; chat-lazy-parts.spec.tsx covers the load.
const parts = { parts: createMessageParts } satisfies MessageAnswerUi;
const chat = (session: AgentSession, props: Partial<ChatProps> = {}) => (
  <Chat session={session} generativeUi={{ answerUi: parts }} {...props} />
);
const blocks = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-block]')].map((node) =>
    node.getAttribute('data-block')
  );
const ASKS = 'This interactive block has not run yet.';

describe('Chat with no answerUi configuration', () => {
  it('shows a quoted program as code and runs only the next root block', async () => {
    const live = start([user('u1')], true);
    const view = render(<Chat session={live.session} />);
    const example = '````md\n' + fence() + '\n````';
    live.show([user('u1'), writing('a1', example.slice(0, -5))], true);
    await act(() => vi.dynamicImportSettled());
    expect(engine.props).toEqual([]);
    expect(view.container.querySelector('pre')?.textContent).toContain('function Answer');
    live.show([user('u1'), done('a1', example + '\n\n' + fence())]);
    await act(() => vi.dynamicImportSettled());
    expect(engine.runs).toEqual(['a1/0:0']);
    expect(view.queryByRole('button', { name: 'Run' })).toBeNull();
    expect(view.container.querySelector('pre')?.textContent).toContain('function Answer');
  });

  it('runs a block of a reply that streams in, with the built-in renderer', async () => {
    const live = start([user('u1')], true);
    const view = render(<Chat session={live.session} />);
    live.show(
      [user('u1'), writing('a1', 'Before.\n\n' + fence().slice(0, 40))],
      true
    );
    await act(() => vi.dynamicImportSettled());
    expect(blocks(view.container)).toEqual(['a1/0:0']);
    expect(view.container.querySelector('pre')).toBeNull();
    live.show([user('u1'), done('a1')]);
    expect(view.container.querySelector('[data-block]')?.textContent).toBe(
      'complete'
    );
    expect(engine.runs).toEqual(['a1/0:0']);
    expect(view.container.textContent).toContain('After.');
  });

  it('asks before it runs a block of a loaded conversation', async () => {
    const live = start([user('u1'), done('a1')]);
    const view = render(<Chat session={live.session} />);
    await act(() => vi.dynamicImportSettled());
    expect(view.container.textContent).toContain('Before.');
    expect(view.container.textContent).toContain('After.');
    expect(view.container.textContent).not.toContain('function Answer');
    const run = view.getByRole('button', { name: 'Run' });
    expect(
      document.getElementById(run.getAttribute('aria-describedby') ?? '')
        ?.textContent
    ).toBe(ASKS);
    expect(engine.props).toEqual([]);
    fireEvent.click(run);
    expect(blocks(view.container)).toEqual(['a1/0:0']);
    expect(view.queryByRole('button', { name: 'Run' })).toBeNull();
    expect(view.container.textContent).not.toContain(ASKS);
  });

  it('stays on beside other generativeUi options', () => {
    const live = start([user('u1'), writing('a1')], true);
    const view = render(
      chat(live.session, {
        generativeUi: { registry: {}, skeletonLabel: 'Wait', answerUi: parts },
      })
    );
    expect(blocks(view.container)).toEqual(['a1/0:0']);
  });

  it('shows code and asks nothing when answerUi is false', async () => {
    const live = start([user('u1'), done('a1'), user('u2')], true);
    const view = render(
      <Chat session={live.session} generativeUi={{ answerUi: false }} />
    );
    live.show([user('u1'), done('a1'), user('u2'), writing('a2')], true);
    await act(() => vi.dynamicImportSettled());
    expect(view.container.querySelectorAll('pre')).toHaveLength(2);
    expect(view.container.textContent).toContain('function Answer');
    expect(view.queryByRole('button', { name: 'Run' })).toBeNull();
    expect(engine.props).toEqual([]);
  });

  it('unmounts live and manually run history on rollback and leaves late chunks as code', async () => {
    const history = [user('u1'), done('a1'), user('u2')];
    const live = start(history, true);
    const view = render(chat(live.session));
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    live.show([...history, writing('a2', BLOCK.slice(0, 40))], true);
    expect(blocks(view.container)).toHaveLength(2);
    view.rerender(<Chat session={live.session} generativeUi={{ answerUi: false }} />);
    expect(blocks(view.container)).toEqual([]);
    live.show([...history, done('a2')]);
    await act(() => vi.dynamicImportSettled());
    expect(view.container.querySelectorAll('pre')).toHaveLength(2);
    expect(view.container.textContent).toContain('After.');
    expect(view.queryByRole('button', { name: 'Run' })).toBeNull();
    expect(engine.runs).toHaveLength(2);
    view.rerender(chat(start([...history, done('a2')]).session));
    expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(2);
    expect(blocks(view.container)).toEqual([]);
  });

  it('leaves an unsupported fence inert beside a supported one', () => {
    const message = BLOCK.replace('answer-ui-v1', 'answer-ui-v2') + '\n\n' + fence();
    const live = start([user('u1'), writing('a1', message)], true);
    const view = render(chat(live.session));
    expect(blocks(view.container)).toHaveLength(1);
    expect(view.container.querySelector('pre')?.textContent).toContain('function Answer');
  });

  it('leaves blocks in the text of a custom renderMessage', () => {
    const live = start([user('u1'), writing('a1')], true);
    const seen: string[] = [];
    render(
      <Chat
        session={live.session}
        renderMessage={(row) => {
          seen.push(...row.presentation.parts.map((part) => part.type));
          return row.message.content;
        }}
      />
    );
    expect(new Set(seen)).toEqual(new Set(['markdown']));
  });

  it('draws nothing of a block in a message the assistant did not write', () => {
    const live = start([{ ...user('u1'), content: BLOCK }]);
    const view = render(chat(live.session));
    expect(view.container.textContent).toContain('function Answer');
    expect(view.queryByRole('button', { name: 'Run' })).toBeNull();
  });
});

describe('which blocks wait', () => {
  it('not those of a reply sent whole during a run that had its question', () => {
    const live = start([user('u1')], true);
    const view = render(chat(live.session));
    live.show([user('u1'), done('a1')]);
    expect(blocks(view.container)).toEqual(['a1/0:0']);
  });

  it('those of history that arrives late, and not the reply after it', () => {
    const live = start([]);
    const view = render(chat(live.session));
    const history = [user('u1'), done('a1')];
    live.show(history);
    expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
    live.show([...history, user('u2')], true);
    live.show([...history, user('u2'), writing('a2')], true);
    expect(blocks(view.container)).toEqual(['a2/0:0']);
    expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
  });

  it('those of a stored message that goes on streaming on screen', () => {
    const live = start([user('u1'), done('a1', BLOCK.slice(0, 40))]);
    const view = render(chat(live.session));
    live.show([user('u1'), writing('a1')], true);
    live.show([user('u1'), done('a1')]);
    expect(blocks(view.container)).toEqual([]);
    expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
  });

  it('decides the same in StrictMode, and when chat is mounted again', () => {
    const old = [user('u1'), done('a1', OTHER), user('u2')];
    const live = start(old, true);
    const ui = <StrictMode>{chat(live.session)}</StrictMode>;
    const view = render(ui);
    live.show([...old, writing('a2')], true);
    live.show([...old, done('a2')]);
    expect(blocks(view.container)).toEqual(['a2/0:0']);
    expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
    view.unmount();
    const again = render(ui);
    expect(blocks(again.container)).toEqual(['a2/0:0']);
    expect(again.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
  });

  it('knows a new reply by its session: another one with the same ids waits', () => {
    const live = start([user('u1'), writing('a1')], true);
    const view = render(chat(live.session));
    expect(blocks(view.container)).toEqual(['a1/0:0']);
    const stored = start([user('u1'), done('a1')]);
    view.rerender(chat(stored.session));
    expect(blocks(view.container)).toEqual([]);
    expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
  });

  it.each(['a2', 'a1'])(
    'not those of an answer that Regenerate writes again as %s',
    (id) => {
      const live = start([user('u1'), done('a1')]);
      const view = render(chat(live.session));
      expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
      live.show([user('u1')], true);
      live.show([user('u1'), writing(id)], true);
      live.show([user('u1'), done(id)]);
      expect(blocks(view.container)).toEqual([`${id}/0:0`]);
    }
  );

  it('not those of the answer to an edited question', () => {
    const live = start([user('u1'), done('a1')]);
    const view = render(chat(live.session));
    live.show([user('u2')], true);
    live.show([user('u2'), writing('a2')], true);
    expect(blocks(view.container)).toEqual(['a2/0:0']);
  });

  it('remembers both kinds across a version switch', () => {
    const live = start([user('u1'), done('a1', OTHER)]);
    const view = render(chat(live.session));
    live.show([user('u1')], true);
    live.show([user('u1'), writing('a2')], true);
    live.show([user('u1'), done('a2')]);
    // The stored version still waits, and runs from then on once it was run.
    live.show([user('u1'), done('a1', OTHER)]);
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    live.show([user('u1'), done('a2')]);
    expect(blocks(view.container)).toEqual(['a2/0:0']);
    live.show([user('u1'), done('a1', OTHER)]);
    expect(blocks(view.container)).toEqual(['a1/0:0']);
  });
});

describe('a waiting block', () => {
  it('runs alone, and is not asked about again after a remount', () => {
    const two = done('a1', `${OTHER}\n\nThen.\n\n${fence()}`);
    const live = start([user('u1'), two]);
    const view = render(chat(live.session));
    expect(view.getAllByText(ASKS)).toHaveLength(2);
    fireEvent.click(view.getByRole('button', { name: 'Run 2' }));
    expect(blocks(view.container)).toEqual(['a1/1:0']);
    expect(view.getAllByRole('button', { name: 'Run 1' })).toHaveLength(1);
    view.unmount();
    const again = render(chat(live.session));
    expect(blocks(again.container)).toEqual(['a1/1:0']);
    expect(again.getAllByRole('button', { name: 'Run 1' })).toHaveLength(1);
  });

  it('keeps focus in its place, also when its renderer then fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const live = start([user('u1'), done('a1')]);
    const fails: MessageAnswerUi = {
      ...parts,
      render: () => {
        throw new Error('block failed');
      },
    };
    for (const answerUi of [fails, parts]) {
      const { session } = start(live.session.getSnapshot().messages);
      const view = render(chat(session, { generativeUi: { answerUi } }));
      const run = view.getByRole('button', { name: 'Run' });
      run.focus();
      fireEvent.click(run);
      const place = document.activeElement;
      expect(place).not.toBe(document.body);
      expect(
        place?.contains(
          view.container.querySelector(
            answerUi === fails ? '[role="status"]' : '[data-block]'
          )
        )
      ).toBe(true);
      cleanup();
    }
  });

  it('asks again when another program takes its place, on screen or on return', () => {
    const live = start([user('u1'), done('a1')]);
    const view = render(chat(live.session));
    const press = () =>
      fireEvent.click(view.getByRole('button', { name: 'Run' }));
    press();
    live.show([user('u1'), done('a1', fence('function Other() {}'))]);
    expect(blocks(view.container)).toEqual([]);
    const run = view.getByRole('button', { name: 'Run' });
    run.focus();
    press();
    expect(blocks(view.container)).toHaveLength(1);
    expect(document.activeElement).not.toBe(document.body);
    view.unmount();
    live.show([user('u1'), done('a1', fence('function Third() {}'))]);
    const again = render(chat(live.session));
    expect(blocks(again.container)).toEqual([]);
    expect(again.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
  });

  it.each([
    ['empty', '', SOURCE],
    ['extended', SOURCE, SOURCE + ' // changed'],
    ['shortened', SOURCE + ' // changed', SOURCE],
  ])('asks again for a replacement of a finished block (%s)', (_, first, next) => {
    const live = start([user('u1'), done('a1', fence(first))]);
    const view = render(chat(live.session));
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    expect(blocks(view.container)).toEqual(['a1/0:0']);
    live.show([
      user('u1'),
      { ...done('a1', fence(next)), delivery: completeDelivery('again', 'success') },
    ]);
    expect(blocks(view.container)).toEqual([]);
    expect(view.getByRole('button', { name: 'Run' })).toBeTruthy();
    expect(engine.runs).toEqual(['a1/0:0']);
  });

  it('waits for the closing fence when replaying a completed program in the same epoch', () => {
    const live = start([user('u1'), done('a1')]);
    const view = render(chat(live.session));
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    for (const prefix of [SOURCE.slice(0, 15), SOURCE]) {
      const replay = {
        ...done('a1', 'Before.\n\n```answer-ui-v1\n' + prefix),
        delivery: streamingDelivery('replay'),
      };
      live.show([user('u1'), replay], true);
      expect(blocks(view.container)).toEqual([]);
      expect(view.getByRole('button', { name: 'Run' })).toBeTruthy();
    }
    const whole = { ...done('a1'), delivery: completeDelivery('replay', 'success') };
    live.show([user('u1'), whole]);
    expect(blocks(view.container)).toEqual(['a1/0:0']);
  });

  it('keeps running while the program that was agreed to is still written', () => {
    const stored = 'Before.\n\n' + fence().slice(0, 40);
    const live = start([user('u1'), done('a0', 'Hi')]);
    const view = render(chat(live.session));
    // A run nobody saw begin, on a message that was there.
    live.show([user('u1'), done('a1', 'Before.')]);
    live.show([user('u1'), writing('a1', stored)], true);
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    live.show([user('u1'), writing('a1')], true);
    live.show([user('u1'), done('a1')]);
    expect(blocks(view.container)).toEqual(['a1/0:0']);
    expect(engine.runs).toEqual(['a1/0:0']);
    // Only the completed source may run again, even under the original ID.
    live.show([user('u1'), done('a1', BLOCK.replace('Hi', 'Other'))]);
    expect(blocks(view.container)).toEqual([]);
    expect(view.getByRole('button', { name: 'Run' })).toBeTruthy();
    live.show([user('u1'), done('renamed')]);
    expect(blocks(view.container)).toEqual(['renamed/0:0']);
  });

  it('asks again when a block closes without whole lines of the approved stream', () => {
    const live = start([user('u1'), done('a1', 'Before.')]);
    const view = render(chat(live.session));
    const open = '```answer-ui-v1\n' + SOURCE + '\n// note\n// second';
    const continued = { ...done('a1', open), delivery: streamingDelivery('continued') };
    live.show([user('u1'), continued], true);
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    expect(blocks(view.container)).toEqual(['a1/0:0']);
    live.show([user('u1'), done('a1', fence())]);
    expect(blocks(view.container)).toEqual([]);
    expect(view.getByRole('button', { name: 'Run' })).toBeTruthy();
    live.show([user('u1'), done('renamed', fence())]);
    expect(blocks(view.container)).toEqual([]);
    expect(engine.runs).toEqual(['a1/0:0']);
  });

  it('asks again when a stream changes after the prefix that was approved', () => {
    const live = start([user('u1'), done('a1', 'Before.')]);
    const view = render(chat(live.session));
    const open = fence().slice(0, -4);
    live.show([user('u1'), writing('a1', open.slice(0, 36))], true);
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    live.show([user('u1'), writing('a1', open)], true);
    expect(blocks(view.container)).toEqual(['a1/0:0']);
    live.show([user('u1'), writing('a1', open.replace('Hi', 'Other'))], true);
    expect(blocks(view.container)).toEqual([]);
    expect(view.getByRole('button', { name: 'Run' })).toBeTruthy();
  });

  it.each(['interrupted', 'removed', 'unmounted'])(
    'drops provisional consent when a stream is %s',
    (how) => {
      const live = start([user('u1'), done('a1', 'Before.')]);
      const view = render(chat(live.session));
      const open = fence().slice(0, 36);
      live.show([user('u1'), writing('a1', open)], true);
      fireEvent.click(view.getByRole('button', { name: 'Run' }));
      expect(blocks(view.container)).toHaveLength(1);
      if (how === 'interrupted') {
        live.show([user('u1'), done('a1', open)]);
        expect(view.getByText('This interactive block did not finish.')).toBeTruthy();
      } else if (how === 'removed') {
        live.show([user('u1'), done('a1', 'Before.')]);
      } else {
        view.unmount();
      }
      live.show([user('u1'), done('a1')]);
      const again = how === 'unmounted' ? render(chat(live.session)) : view;
      expect(blocks(again.container)).toEqual([]);
      expect(again.getByRole('button', { name: 'Run' })).toBeTruthy();
    }
  );

  it('wraps the renderer of an app that gave no accepts', () => {
    const live = start([user('u1'), done('a1')]);
    const own = vi.fn(() => <section data-block="own" />);
    const view = render(
      chat(live.session, {
        generativeUi: {
          answerUi: {
            ...parts,
            render: own,
            labels: { waiting: 'Von früher.', run: 'Ausführen' },
          },
          sourceDetails: true,
        },
      })
    );
    expect(own).not.toHaveBeenCalled();
    expect(view.container.textContent).toContain('Von früher.');
    // The program can be read before it runs.
    expect(view.container.querySelector('details pre')?.textContent).toBe(
      SOURCE
    );
    fireEvent.click(view.getByRole('button', { name: 'Ausführen' }));
    expect(blocks(view.container)).toEqual(['own']);
  });

  it('is an incomplete block when its fence never closed', () => {
    const live = start([user('u1'), done('a1', BLOCK.slice(0, 40))]);
    const view = render(chat(live.session));
    expect(view.queryByRole('button', { name: 'Run' })).toBeNull();
    expect(view.container.textContent).toContain(
      'This interactive block did not finish.'
    );
  });

  it('is left out of Copy like a running one', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator), { clipboard: { writeText } })
    );
    const live = start([user('u1'), done('a1')]);
    const view = render(chat(live.session, { messageActions: true }));
    fireEvent.click(view.getByRole('button', { name: 'Copy' }));
    await act(async () => undefined);
    expect(writeText.mock.calls).toEqual([['Before.\n\nAfter.']]);
  });

  it('is rendered on a server, and a new reply is its block', () => {
    const stored = renderToString(
      chat(start([user('u1'), done('a1')]).session)
    );
    expect(stored).toContain(ASKS);
    expect(stored).not.toContain('data-block');
    const live = renderToString(
      chat(start([user('u1'), writing('a1')], true).session)
    );
    expect(live).toContain('data-block="a1/0:0"');
  });
});

describe('a server that renames its messages', () => {
  // One block ran by itself, the other after Run.
  const both = () => {
    const live = start([user('u1'), done('a1', OTHER)]);
    const view = render(chat(live.session));
    fireEvent.click(view.getByRole('button', { name: 'Run' }));
    live.show([user('u1'), done('a1', OTHER), user('u2')], true);
    live.show([user('u1'), done('a1', OTHER), user('u2'), writing('a2')], true);
    expect(blocks(view.container)).toEqual(['a1/0:0', 'a2/0:0']);
    return { live, view };
  };

  it('keeps the blocks that ran, each time', () => {
    const { live, view } = both();
    for (const by of ['x', 'y']) {
      live.show([
        user(by + 1),
        done(by + 2, OTHER),
        user(by + 3),
        done(by + 4),
      ]);
      expect(blocks(view.container)).toEqual([`${by}2/0:0`, `${by}4/0:0`]);
      expect(view.queryByRole('button', { name: 'Run' })).toBeNull();
    }
  });

  it('asks about a program that did not run, and one that only began the same', () => {
    const { live, view } = both();
    live.show([
      user('x1'),
      done('x2', fence('function Third() {}')),
      user('x3'),
      done('x4', fence(SOURCE + '\n')),
      done('x5', fence(SOURCE.slice(0, -1))),
    ]);
    expect(blocks(view.container)).toEqual([]);
    expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(3);
  });

  it('asks again when it was still writing the program', () => {
    const live = start([user('u1')], true);
    const view = render(chat(live.session));
    const half = 'function Answer() {';
    live.show([user('u1'), writing('a1', '```answer-ui-v1\n' + half)], true);
    expect(blocks(view.container)).toEqual(['a1/0:0']);
    live.show([user('x1'), done('x2', fence(half))]);
    expect(blocks(view.container)).toEqual([]);
    expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
  });

  it('does not start a block that already asks on screen', () => {
    const live = start([user('u1'), done('a1'), user('u2')], true);
    const view = render(chat(live.session));
    const next = [user('u1'), done('a1'), user('u2')];
    live.show([...next, writing('a2')], true);
    live.show([...next, done('a2')]);
    expect(blocks(view.container)).toEqual(['a2/0:0']);
    expect(view.getAllByRole('button', { name: 'Run' })).toHaveLength(1);
  });
});

describe('where the application authorizes', () => {
  const history = [user('u1'), done('a1'), user('u2'), done('a2')];

  it('accepts decides alone: no question for one, code for the other', () => {
    const view = render(
      chat(start(history).session, {
        generativeUi: {
          answerUi: { ...parts, accepts: ({ id }) => id === 'a1' },
        },
      })
    );
    expect(blocks(view.container)).toEqual(['a1/0:0']);
    expect(view.container.querySelectorAll('pre')).toHaveLength(1);
    expect(view.queryByRole('button', { name: 'Run' })).toBeNull();
  });

  it('its own projector does too, in Chat and in MessageList', () => {
    const { session } = start(history);
    const content = () =>
      createMessageContent({
        answerUi: ({ id }) => id === 'a2',
        parts: createMessageParts,
      });
    for (const ui of [
      <Chat session={session} content={content()} />,
      <MessageList rows={content().project(session.getSnapshot())} />,
    ]) {
      const view = render(ui);
      expect(blocks(view.container)).toEqual(['a2/0:0']);
      expect(view.container.querySelectorAll('pre')).toHaveLength(1);
      expect(view.queryByRole('button', { name: 'Run' })).toBeNull();
      cleanup();
    }
  });
});
