import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { lazy, useEffect, useState, type ComponentType } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSession,
  type AgentSnapshot,
  type Message,
} from '@threadplane/core';
import {
  createMessageContent as createContent,
  type MessageContentOptions,
  type MessageRow,
} from '@threadplane/content/messages';
import { createMessageParts } from '@threadplane/content/message-parts';
import {
  Chat,
  MessageList,
  type InteractivePartProps,
  type MessageA2uiContent,
  type MessageGenerativeUi,
} from './index';

// JSON nested thousands of levels deep overflows the stack in the parser, after
// seconds of work. This prop stands in for it; everything else parses for real.
const TOO_DEEP = 'nests-too-deep';
vi.mock('@threadplane/content/json', async (original) => {
  const json = await original<typeof import('@threadplane/content/json')>();
  return {
    ...json,
    createJson: (input: Parameters<typeof json.createJson>[0]) => {
      if (input?.content.includes('nests-too-deep'))
        throw new RangeError('Maximum call stack size exceeded');
      return json.createJson(input);
    },
  };
});

// Handed the tracker, every projection here has its parts at once;
// chat-lazy-parts.spec.tsx covers a projector that loads it.
const createMessageContent = (options: MessageContentOptions = {}) =>
  createContent({ parts: createMessageParts, ...options });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

interface Turn {
  readonly name: string;
  readonly role: Message['role'];
  readonly content: string;
  readonly phase: 'streaming' | 'complete';
  readonly outcome?: 'success' | 'error' | 'paused';
  readonly authorized: boolean;
  readonly toolCallIds?: readonly string[];
  readonly expect: {
    readonly format: 'pending' | 'markdown' | 'json-render' | 'a2ui';
    readonly surface: boolean;
    readonly parts: readonly string[];
    readonly phases?: readonly string[];
    readonly reasons?: readonly string[];
    readonly copyText?: string;
  };
}

// The parity fixture shared with content and Angular chat. It lives at the
// workspace root, which is the working directory or one of its parents.
const fixture = (() => {
  for (let from = process.cwd(); ; from = dirname(from)) {
    const path = join(from, 'fixtures/generative-ui/turns.json');
    if (existsSync(path)) return path;
    if (dirname(from) === from) throw new Error('fixtures/generative-ui/turns.json not found');
  }
})();
const { turns } = JSON.parse(readFileSync(fixture, 'utf8')) as {
  readonly turns: readonly Turn[];
};

const named = (name: string): Turn => {
  const turn = turns.find((each) => each.name === name);
  if (!turn) throw new Error(`No recorded turn named ${name}`);
  return turn;
};
const message = (turn: Turn): Message =>
  ({
    id: 'm',
    role: turn.role,
    content: turn.content,
    delivery:
      turn.phase === 'streaming'
        ? streamingDelivery('g')
        : completeDelivery('g', turn.outcome ?? 'success'),
    ...(turn.toolCallIds ? { toolCallIds: turn.toolCallIds } : {}),
    ...(turn.role === 'tool' ? { toolCallId: 'call_0' } : {}),
  } as Message);
const snapshot = (messages: readonly Message[]): AgentSnapshot => ({
  status: 'idle',
  messages,
  toolCalls: [],
});
const project = (turn: Turn) =>
  createMessageContent({ interactive: () => turn.authorized }).project(
    snapshot([message(turn)])
  );
const assistant = (content: string, streaming = false, id = 'a'): Message => ({
  id,
  role: 'assistant',
  content,
  delivery: streaming ? streamingDelivery('g') : completeDelivery('g', 'success'),
});
const rows = (...messages: Message[]) =>
  createMessageContent().project(snapshot(messages));

const registry: NonNullable<MessageGenerativeUi['registry']> = {
  Card: (view) => <section data-view="card">{String(view.props['title'])}</section>,
};
const clipboard = () => {
  const writeText = vi.fn<(text: string) => Promise<void>>(async () => undefined);
  vi.stubGlobal(
    'navigator',
    Object.assign(Object.create(navigator), { clipboard: { writeText } })
  );
  return writeText;
};
const settle = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
const kinds = (container: HTMLElement) =>
  [...container.querySelectorAll('.tp-chat-generative-ui')].map((node) =>
    node.getAttribute('data-kind')
  );
/** The body's children in order: Markdown slices and interactive blocks. */
const sequence = (container: HTMLElement) =>
  [...(container.querySelector('.tp-chat-message__body')?.children ?? [])]
    .map((node) =>
      node.matches('.tp-markdown')
        ? 'markdown'
        : node.matches('[data-kind="intelligent-ui"]')
        ? 'interactive'
        : node.matches('.tp-chat-message__literal')
        ? 'literal'
        : node.getAttribute('data-kind') ?? node.tagName.toLowerCase()
    )
    .filter((name) => name !== 'span');

/** The content without its column-one blocks, one blank line at each seam. */
const withoutBlocks = (content: string) =>
  content
    .split(/^```threadplane-ui-v1\n[\s\S]*?^```$/m)
    .map((piece) => piece.trim())
    .filter(Boolean)
    .join('\n\n');

const SOURCE = 'function Answer() {\n  return (<stack><text>Hi</text></stack>)\n}';

describe('MessageList presentation: recorded turns', () => {
  describe.each(turns.map((turn) => [turn.name, turn] as const))(
    '%s',
    (_name, turn) => {
      const copyable =
        turn.role === 'assistant' &&
        turn.phase === 'complete' &&
        !turn.expect.surface;

      it('renders with every renderer configured', async () => {
        const writeText = clipboard();
        const a2ui: MessageA2uiContent[] = [];
        const blocks: InteractivePartProps[] = [];
        const view = render(
          <MessageList
            rows={project(turn)}
            messageActions
            generativeUi={{
              registry,
              renderA2ui: (content) => {
                a2ui.push(content);
                return <section>surface</section>;
              },
              intelligentUi: {
                accepts: () => turn.authorized,
                render: (props) => {
                  blocks.push(props);
                  return <section data-block={props.part.key} />;
                },
              },
            }}
          />
        );
        const { format, parts } = turn.expect;
        const interactive = parts.filter((part) => part === 'interactive');
        const phases = turn.expect.phases ?? [];
        const live = phases.filter((phase) => phase !== 'incomplete');

        if (turn.role === 'tool') expect(sequence(view.container)).toEqual(['literal']);
        else if (format === 'pending') {
          expect(sequence(view.container)).toEqual([]);
          expect(view.container.querySelector('.tp-chat-message__body')?.textContent).toBe('');
        } else if (format === 'json-render')
          expect(kinds(view.container)).toEqual([
            turn.phase === 'streaming' ? 'skeleton' : 'spec',
          ]);
        else if (format === 'a2ui') expect(kinds(view.container)).toEqual(['a2ui']);
        else expect(sequence(view.container)).toEqual(parts);

        expect(a2ui.map((content) => content.source)).toEqual(
          format === 'a2ui' ? [turn.content.slice('---a2ui_JSON---'.length)] : []
        );
        if (format !== 'json-render')
          expect(view.container.querySelector('[data-view="card"]')).toBeNull();
        else if (turn.phase === 'complete')
          expect(view.container.querySelector('[data-view="card"]')?.textContent).toBe('Ops');

        // The projected row carries the recorded decision.
        const [projected] = project(turn);
        expect(projected.presentation.format).toBe(format);
        expect(projected.presentation.surface).toBe(turn.expect.surface);
        expect(projected.presentation.parts.map((part) => part.type)).toEqual(parts);
        // A surface is what the reader sees only for an assistant message.
        expect(kinds(view.container).some((kind) => kind !== 'intelligent-ui')).toBe(
          turn.expect.surface
        );

        // The blocks in the DOM, in order, with the recorded phases and reasons.
        const shown = [
          ...view.container.querySelectorAll(
            '.tp-chat-message__body > [data-kind="intelligent-ui"]'
          ),
        ];
        expect(shown.map((node) => node.getAttribute('data-phase'))).toEqual(phases);
        expect(
          shown.flatMap((node) => node.getAttribute('data-reason') ?? [])
        ).toEqual(turn.expect.reasons ?? []);
        expect(shown.map((node) => node.getAttribute('role') === 'status')).toEqual(
          phases.map((phase) => phase === 'incomplete')
        );
        expect(
          [...view.container.querySelectorAll('[data-block]')].map((node) =>
            node.getAttribute('data-block')
          )
        ).toEqual(
          phases.flatMap((phase, index) => (phase === 'incomplete' ? [] : [`${index}:0`]))
        );
        expect(new Set(blocks.map(({ part }) => part.index)).size).toBe(live.length);
        for (const { part, message: owner, labels } of blocks) {
          expect(part.source).toContain('function Answer()');
          expect(owner.id).toBe('m');
          expect(labels.retry).toBe('Retry');
        }
        expect(view.queryAllByRole('status')).toHaveLength(
          (phases.length - live.length) + (format === 'json-render' && turn.phase === 'streaming' ? 1 : 0)
        );

        const copy = view.queryByRole('button', { name: 'Copy' });
        expect(copy !== null).toBe(copyable);
        if (copy) {
          fireEvent.click(copy);
          await settle();
          // Worked out here from the turn's own content, whatever its
          // outcome: the prose when blocks are shown, else the content.
          const expected = interactive.length ? withoutBlocks(turn.content) : turn.content;
          if (turn.expect.copyText !== undefined)
            expect(expected).toBe(turn.expect.copyText);
          if (interactive.length) expect(expected).not.toContain('function Answer');
          expect(writeText.mock.calls).toEqual([[expected]]);
        }
      });

      it('renders as text with no renderer configured', async () => {
        const writeText = clipboard();
        const view = render(<MessageList rows={project(turn)} messageActions />);
        expect(kinds(view.container)).toEqual([]);
        expect(sequence(view.container)).toEqual([
          turn.role === 'tool' ? 'literal' : 'markdown',
        ]);
        expect(view.queryByRole('status')).toBeNull();
        const copy = view.queryByRole('button', { name: 'Copy' });
        expect(copy !== null).toBe(
          turn.role === 'assistant' && turn.phase === 'complete'
        );
        if (copy) {
          fireEvent.click(copy);
          await settle();
          // What is shown is what is copied: an unrendered block is still code.
          expect(writeText.mock.calls).toEqual([[turn.content]]);
        }
      });
    }
  );
});

describe('MessageList presentation: JSON that starts with a brace', () => {
  const TRUNCATED =
    '{"root":"card","elements":{"card":{"type":"Card","props":{"title":"Ops"},"children":[]},"next":{"type":"Ca';

  it('shows completed non-spec JSON as Markdown with its actions, registry or not', async () => {
    for (const generativeUi of [{ registry }, undefined]) {
      const writeText = clipboard();
      const view = render(
        <MessageList
          rows={rows(assistant('{"answer":42}'))}
          generativeUi={generativeUi}
          messageActions
        />
      );
      expect(kinds(view.container)).toEqual([]);
      expect(view.container.textContent).toContain('"answer":42');
      fireEvent.click(view.getByRole('button', { name: 'Copy' }));
      await settle();
      expect(writeText.mock.calls).toEqual([['{"answer":42}']]);
      cleanup();
    }
  });

  it('still renders a truncated spec whose root element arrived, without actions', () => {
    const view = render(
      <MessageList
        rows={rows(assistant(TRUNCATED))}
        generativeUi={{ registry }}
        messageActions
      />
    );
    expect(kinds(view.container)).toEqual(['spec']);
    expect(view.container.querySelector('[data-view="card"]')?.textContent).toBe('Ops');
    expect(view.queryByRole('button', { name: 'Copy' })).toBeNull();
  });

  it('keeps the transcript when a spec candidate nests too deep to parse', () => {
    const deep = `{"root":"r","elements":{"r":{"type":"Card","props":{"title":"${TOO_DEEP}`;
    for (const streaming of [true, false]) {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const view = render(
        <MessageList
          rows={rows(
            assistant('An earlier answer', false, 'earlier'),
            assistant(deep, streaming)
          )}
          generativeUi={{ registry }}
          messageActions
        />
      );
      expect(view.container.textContent).toContain('An earlier answer');
      expect(kinds(view.container)).toEqual(streaming ? ['skeleton'] : []);
      if (!streaming) expect(view.container.textContent).toContain('"root":"r"');
      errors.mockRestore();
      cleanup();
    }
  });

  it('shows a truncated spec as text with actions when no registry is set', () => {
    const view = render(
      <MessageList rows={rows(assistant(TRUNCATED))} messageActions />
    );
    expect(kinds(view.container)).toEqual([]);
    expect(view.getAllByRole('button', { name: 'Copy' })).toHaveLength(1);
  });

  it('shows a completed candidate with no renderable root as text with actions', () => {
    const view = render(
      <MessageList
        rows={rows(assistant('{"root":"card","elem'))}
        generativeUi={{ registry }}
        messageActions
      />
    );
    expect(kinds(view.container)).toEqual([]);
    expect(view.container.textContent).toContain('"root"');
    expect(view.getAllByRole('button', { name: 'Copy' })).toHaveLength(1);
  });

  it('gives a surface whose view throws back to text, with its actions', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = render(
      <MessageList
        rows={rows(assistant(named('completed spec').content))}
        generativeUi={{
          registry: {
            Card: () => {
              throw new Error('view failed');
            },
          },
        }}
        messageActions
      />
    );
    expect(kinds(view.container)).toEqual([]);
    expect(view.container.textContent).toContain('"root"');
    expect(view.getAllByRole('button', { name: 'Copy' })).toHaveLength(1);
    error.mockRestore();
  });

  it('works for a row built by hand without a presentation', () => {
    // The shape of a row from before `presentation` existed.
    const bare = ({ id, role, message, markdown, toolCalls }: MessageRow) =>
      ({ id, role, message, markdown, toolCalls } as MessageRow);
    const [built] = rows(assistant('{"answer":42}'));
    const view = render(
      <MessageList
        rows={[bare(built)]}
        generativeUi={{ registry }}
        messageActions
      />
    );
    expect(kinds(view.container)).toEqual([]);
    expect(view.getAllByRole('button', { name: 'Copy' })).toHaveLength(1);
    cleanup();
    const [spec] = rows(assistant(named('completed spec').content));
    const surface = render(
      <MessageList
        rows={[bare(spec)]}
        generativeUi={{ registry }}
        messageActions
      />
    );
    expect(kinds(surface.container)).toEqual(['spec']);
    expect(surface.queryByRole('button', { name: 'Copy' })).toBeNull();
  });
});

describe('MessageList presentation: intelligentUi', () => {
  const two = named('authorized two calculators');
  const one = named('authorized mixed answer');
  const failed = named('authorized answer on a failed run');

  it('contains a block whose render throws and keeps the rest of the message', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = render(
      <MessageList
        rows={project(two)}
        messageActions
        generativeUi={{
          intelligentUi: {
            accepts: () => true,
            render: ({ part }) => {
              if (part.index === 0) throw new Error('block failed');
              return <section data-block={part.key}>Hotel block</section>;
            },
          },
        }}
      />
    );
    // The failed block's status stands where the block was.
    expect(sequence(view.container)).toEqual([
      'markdown',
      'interactive',
      'markdown',
      'interactive',
      'markdown',
    ]);
    expect(view.container.querySelectorAll('[data-block]')).toHaveLength(1);
    const status = view.getByRole('status');
    expect(status.textContent).toBe('This interactive block is unavailable.');
    expect(view.container.textContent).toContain('Fuel first.');
    expect(view.container.textContent).toContain('Then the hotel.');
    expect(view.container.textContent).toContain('Hotel block');
    expect(view.container.textContent).toContain('Done.');
    expect(view.getAllByRole('button', { name: 'Copy' })).toHaveLength(1);
    error.mockRestore();
  });

  it('labels an incomplete block and never calls render for it', () => {
    const renderBlock = vi.fn(() => <section />);
    const view = render(
      <MessageList
        rows={project(failed)}
        generativeUi={{
          intelligentUi: {
            accepts: () => true,
            render: renderBlock,
            labels: { incomplete: 'Unfinished' },
          },
        }}
      />
    );
    expect(renderBlock).not.toHaveBeenCalled();
    expect(view.getByRole('status').textContent).toBe('Unfinished');
    expect(view.container.textContent).toContain('This assumes no interest.');
    expect(view.container.textContent).not.toContain('function Answer');
  });

  it('passes merged labels and the part to render', () => {
    const seen: InteractivePartProps[] = [];
    render(
      <MessageList
        rows={project(one)}
        generativeUi={{
          intelligentUi: {
            accepts: () => true,
            render: (props) => {
              seen.push(props);
              return null;
            },
            labels: { retry: 'Again' },
          },
        }}
      />
    );
    expect(seen[0].labels).toEqual({
      incomplete: 'This interactive block did not finish.',
      unavailable: 'This interactive block is unavailable.',
      retry: 'Again',
    });
    expect(seen[0].part).toMatchObject({
      type: 'interactive',
      key: '0:0',
      index: 0,
      epoch: 0,
      source: SOURCE,
      phase: 'complete',
    });
    expect(seen[0].message.id).toBe('m');
  });

  it('shows the fence as code when intelligentUi is not configured', () => {
    const view = render(
      <MessageList rows={project(one)} generativeUi={{ registry }} messageActions />
    );
    expect(sequence(view.container)).toEqual(['markdown']);
    expect(view.container.querySelector('pre')?.textContent).toContain('function Answer');
  });

  it('adds the source disclosure under a block when sourceDetails is set', () => {
    const view = render(
      <MessageList
        rows={project(one)}
        generativeUi={{
          sourceDetails: { intelligentUi: 'Program' },
          intelligentUi: { accepts: () => true, render: () => <section /> },
        }}
      />
    );
    const details = view.container.querySelector('details.tp-chat-generative-ui__source');
    expect(details?.getAttribute('data-kind')).toBe('intelligent-ui');
    expect(details?.querySelector('p')?.textContent).toBe('Program');
    expect(details?.querySelector('pre')?.textContent).toBe(SOURCE);
  });

  it('keeps a mounted block across streamed growth of its message', () => {
    const content = createMessageContent({ interactive: () => true });
    const at = (length: number, streaming = true) =>
      content.project(
        snapshot([assistant(one.content.slice(0, length), streaming, 'm')])
      );
    let mounts = 0;
    function Block({ part }: InteractivePartProps) {
      useState(() => (mounts += 1));
      return <section data-phase={part.phase} />;
    }
    const generativeUi: MessageGenerativeUi = {
      intelligentUi: { accepts: () => true, render: (props) => <Block {...props} /> },
    };
    const view = render(
      <MessageList rows={at(one.content.indexOf('return'))} generativeUi={generativeUi} />
    );
    expect(view.container.querySelector('section')?.getAttribute('data-phase')).toBe('streaming');
    view.rerender(
      <MessageList rows={at(one.content.length, false)} generativeUi={generativeUi} />
    );
    expect(view.container.querySelector('section')?.getAttribute('data-phase')).toBe('complete');
    expect(mounts).toBe(1);
  });
});

describe('MessageList presentation: a streamed block', () => {
  const one = named('authorized mixed answer');
  const FENCE = '```threadplane-ui-v1\n';
  const opened = one.content.indexOf(FENCE) + FENCE.length;
  const closed = one.content.indexOf('\n```\n') + '\n```'.length;
  /** One projector, as a session has, so the row keeps its tracker. */
  const stream = () => {
    const content = createMessageContent({ interactive: () => true });
    return (text: string, delivery: Message['delivery'] = streamingDelivery('g')) =>
      content.project(
        snapshot([
          { id: 'e', role: 'assistant', content: 'Earlier answer.', delivery: completeDelivery('e', 'success') },
          { id: 'm', role: 'assistant', content: text, delivery },
        ])
      );
  };
  const ui = (render: NonNullable<MessageGenerativeUi['intelligentUi']>['render']) =>
    ({ intelligentUi: { accepts: () => true, render } } satisfies MessageGenerativeUi);
  const last = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>('.tp-chat-message__body')].at(-1) as HTMLElement;

  it('keeps the transcript while a lazy renderer loads', async () => {
    let load!: (module: { default: ComponentType<InteractivePartProps> }) => void;
    const Lazy = lazy(
      () => new Promise<{ default: ComponentType<InteractivePartProps> }>((resolve) => (load = resolve))
    );
    const at = stream();
    const view = render(
      <MessageList
        rows={at(one.content, completeDelivery('g', 'success'))}
        messageActions
        generativeUi={{ ...ui((props) => <Lazy {...props} />), skeletonLabel: 'Loading block' }}
      />
    );
    // Only the block waits: both messages and the prose around it are there.
    expect(view.container.textContent).toContain('Earlier answer.');
    expect(view.container.textContent).toContain('You have $650 saved.');
    expect(view.container.textContent).toContain('This assumes no interest.');
    expect(view.getAllByRole('button', { name: 'Copy' })).toHaveLength(2);
    const block = last(view.container).querySelector('[data-kind="intelligent-ui"]');
    expect(block?.querySelector('[role="status"]')?.textContent).toBe('Loading block');
    expect(view.container.querySelector('[data-block]')).toBeNull();

    await act(async () => {
      load({ default: ({ part }) => <section data-block={part.key} /> });
    });
    expect(view.container.querySelectorAll('[data-block="0:0"]')).toHaveLength(1);
    expect(view.queryByRole('status')).toBeNull();
    expect(view.container.textContent).toContain('Earlier answer.');
  });

  it('never shows the fence of an arriving block as code', () => {
    const at = stream();
    const generativeUi = ui(({ part }) => <section data-block={part.key} />);
    const view = render(<MessageList rows={at('Intro.')} generativeUi={generativeUi} />);
    for (const text of [
      // The bare marks, before the first character of the language.
      'Intro.\n\n```',
      'Intro.\n\n```thread',
      'Intro.\n\n```threadplane-ui-v1',
      'Intro.\n\n```threadplane-ui-v1\n',
      'Intro.\n\n```threadplane-ui-v1\nf',
    ]) {
      view.rerender(<MessageList rows={at(text)} generativeUi={generativeUi} />);
      expect(last(view.container).querySelector('pre'), text).toBeNull();
      expect(last(view.container).textContent, text).toContain('Intro.');
    }
    expect(view.container.querySelectorAll('[data-block="0:0"]')).toHaveLength(1);
  });

  it('still shows a fence of another language, and an unauthorized one, as code', () => {
    const generativeUi = ui(() => <section data-block="" />);
    const other = createMessageContent({ interactive: () => true }).project(
      snapshot([assistant('Intro.\n\n```ts\nconst a = 1;', true)])
    );
    const view = render(<MessageList rows={other} generativeUi={generativeUi} />);
    expect(view.container.querySelector('pre')?.textContent).toContain('const a = 1;');
    cleanup();
    const refused = createMessageContent({ interactive: () => false }).project(
      snapshot([assistant('Intro.\n\n```threadplane-ui-v1\nf', true)])
    );
    const plain = render(<MessageList rows={refused} generativeUi={generativeUi} />);
    expect(plain.container.querySelector('pre')?.textContent).toContain('f');
    expect(plain.container.querySelector('[data-block]')).toBeNull();
    cleanup();
    // The bare marks of an unauthorized message are an ordinary code block.
    const bare = createMessageContent({ interactive: () => false }).project(
      snapshot([assistant('Intro.\n\n```', true)])
    );
    expect(
      render(<MessageList rows={bare} generativeUi={generativeUi} />).container.querySelector('pre')
    ).not.toBeNull();
  });

  it('keeps the prose before a block mounted when the block appears', () => {
    const at = stream();
    const generativeUi = ui(({ part }) => <section data-block={part.key} />);
    const view = render(<MessageList rows={at('Y')} generativeUi={generativeUi} />);
    const prose = () => last(view.container).querySelector('.tp-markdown');
    const first = prose();
    const paragraph = first?.querySelector('p');
    expect(paragraph).not.toBeNull();
    for (let length = 2; length <= one.content.length; length++) {
      view.rerender(
        <MessageList rows={at(one.content.slice(0, length))} generativeUi={generativeUi} />
      );
      expect(prose(), `at ${length}`).toBe(first);
      expect(prose()?.querySelector('p'), `at ${length}`).toBe(paragraph);
    }
    expect(view.container.querySelectorAll('[data-block="0:0"]')).toHaveLength(1);
    // The same holds when authorization is withdrawn: the block goes, the prose stays.
    const refused = createMessageContent({ interactive: () => false });
    view.rerender(
      <MessageList
        rows={refused.project(snapshot([assistant(one.content, true, 'm')]))}
        generativeUi={generativeUi}
      />
    );
    expect(view.container.querySelector('[data-block]')).toBeNull();
  });

  it('does not render a failing block again for every token, and tries again when its phase changes', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const at = stream();
    const phases: string[] = [];
    const generativeUi: MessageGenerativeUi = {
      sourceDetails: true,
      ...ui(({ part }) => {
        phases.push(part.phase);
        if (part.phase !== 'complete') throw new Error('block failed');
        return <section data-block={part.key} />;
      }),
    };
    const view = render(<MessageList rows={at('Y')} generativeUi={generativeUi} />);
    for (let length = 2; length <= closed - 1; length++)
      view.rerender(
        <MessageList rows={at(one.content.slice(0, length))} generativeUi={generativeUi} />
      );
    // One attempt for the phase, which React may run twice before giving up.
    expect(phases.length).toBeGreaterThan(0);
    expect(phases.length).toBeLessThanOrEqual(2);
    expect(new Set(phases)).toEqual(new Set(['streaming']));
    expect(view.getByRole('status').textContent).toBe('This interactive block is unavailable.');
    // The disclosure is outside the failure: the source stays readable.
    expect(
      view.container.querySelector('details[data-kind="intelligent-ui"] pre')?.textContent
    ).toContain('function Answer()');

    view.rerender(
      <MessageList
        rows={at(one.content, completeDelivery('g', 'success'))}
        generativeUi={generativeUi}
      />
    );
    expect(phases.at(-1)).toBe('complete');
    expect(view.container.querySelectorAll('[data-block="0:0"]')).toHaveLength(1);
    expect(view.queryByRole('status')).toBeNull();
    error.mockRestore();
  });

  it('removes a mounted block when its run ends in error', () => {
    const at = stream();
    const log: string[] = [];
    function Block({ part }: InteractivePartProps) {
      useEffect(() => {
        log.push(`mount ${part.key}`);
        return () => void log.push(`unmount ${part.key}`);
      }, [part.key]);
      return <section data-block={part.key} data-phase={part.phase} />;
    }
    const generativeUi = ui((props) => <Block {...props} />);
    const view = render(
      <MessageList rows={at(one.content.slice(0, closed + 1))} generativeUi={generativeUi} />
    );
    expect(view.container.querySelector('[data-block]')?.getAttribute('data-phase')).toBe('closed');
    view.rerender(
      <MessageList
        rows={at(one.content, completeDelivery('g', 'error'))}
        generativeUi={generativeUi}
      />
    );
    expect(log).toEqual(['mount 0:0', 'unmount 0:0']);
    expect(view.container.querySelector('[data-block]')).toBeNull();
    const status = view.getByRole('status');
    expect(status.textContent).toBe('This interactive block did not finish.');
    expect(status.getAttribute('data-reason')).toBe('delivery');
    expect(view.container.textContent).toContain('This assumes no interest.');
    expect(view.container.textContent).not.toContain('function Answer');
  });

  it('gives a block replaced under the same message ID a new owner', () => {
    const at = stream();
    const log: string[] = [];
    function Block({ part }: InteractivePartProps) {
      useEffect(() => {
        log.push(`mount ${part.key}`);
        return () => void log.push(`unmount ${part.key}`);
      }, [part.key]);
      return <section data-block={part.key}>{part.source}</section>;
    }
    const generativeUi = ui((props) => <Block {...props} />);
    const done = completeDelivery('g', 'success');
    const view = render(<MessageList rows={at(one.content, done)} generativeUi={generativeUi} />);
    const replaced = one.content.replace('<text>', '<text>New ');
    expect(replaced).not.toBe(one.content);
    view.rerender(<MessageList rows={at(replaced, done)} generativeUi={generativeUi} />);
    expect(log).toEqual(['mount 0:0', 'unmount 0:0', 'mount 0:1']);
    expect(view.container.querySelector('[data-block="0:1"]')?.textContent).toContain('New ');
    // Identical content again keeps the owner.
    view.rerender(<MessageList rows={at(replaced, done)} generativeUi={generativeUi} />);
    expect(log).toHaveLength(3);
    expect(opened).toBeGreaterThan(0);
  });
});

describe('MessageList presentation: Copy on an answer with blocks', () => {
  it('reports the copied prose, not the message content, to onCopy', async () => {
    const writeText = clipboard();
    const one = named('authorized mixed answer');
    const onCopy = vi.fn();
    const view = render(
      <MessageList
        rows={project(one)}
        messageActions={{ onCopy }}
        generativeUi={{ intelligentUi: { accepts: () => true, render: () => <section /> } }}
      />
    );
    fireEvent.click(view.getByRole('button', { name: 'Copy' }));
    await settle();
    expect(writeText.mock.calls).toEqual([[one.expect.copyText]]);
    expect(onCopy.mock.calls).toEqual([[one.expect.copyText, 'm']]);
  });

  it('offers no Copy for an answer that is only a block, and keeps its other actions', () => {
    const only: Turn = {
      ...named('authorized mixed answer'),
      content: '```threadplane-ui-v1\n' + SOURCE + '\n```',
    };
    const generativeUi: MessageGenerativeUi = {
      intelligentUi: { accepts: () => true, render: ({ part }) => <section data-block={part.key} /> },
    };
    const view = render(
      <MessageList rows={project(only)} messageActions generativeUi={generativeUi} />
    );
    expect(view.container.querySelectorAll('[data-block]')).toHaveLength(1);
    expect(view.queryByRole('button', { name: 'Copy' })).toBeNull();
    expect(view.queryByRole('group', { name: 'Message actions' })).toBeNull();
    cleanup();
    const rated = render(
      <MessageList
        rows={project(only)}
        messageActions={{ onRegenerate: () => undefined }}
        generativeUi={generativeUi}
      />
    );
    expect(rated.queryByRole('button', { name: 'Copy' })).toBeNull();
    expect(rated.getAllByRole('button', { name: 'Regenerate' })).toHaveLength(1);
    cleanup();
    // Shown as code, the same content is copied as code.
    const code = render(<MessageList rows={project(only)} messageActions />);
    expect(code.getAllByRole('button', { name: 'Copy' })).toHaveLength(1);
  });
});

describe('Chat intelligentUi', () => {
  const one = named('authorized mixed answer');
  function session(messages: readonly Message[]): AgentSession {
    const current = snapshot(messages);
    return {
      getSnapshot: () => current,
      subscribe: () => () => undefined,
      submit: async () => undefined,
      stop: async () => undefined,
    } as unknown as AgentSession;
  }

  it('authorizes through accepts and renders the block in its default projector', async () => {
    const view = render(
      <Chat
        session={session([assistant(one.content, false, 'm')])}
        generativeUi={{
          intelligentUi: {
            accepts: (owner) => owner.id === 'm',
            render: ({ part }) => <section data-block={part.key} />,
          },
        }}
      />
    );
    // The default projector loads the tracker; the block follows it.
    expect(view.container.querySelector('[data-block]')).toBeNull();
    expect(view.container.textContent).not.toContain('function Answer');
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(view.container.querySelectorAll('[data-block]')).toHaveLength(1);
    expect(view.container.textContent).not.toContain('function Answer');
  });

  it('does not re-create rows or blocks for an inline accepts closure', () => {
    const live = session([assistant(one.content, false, 'm')]);
    const seen: MessageRow[] = [];
    const parts: unknown[] = [];
    let mounts = 0;
    function Block({ part }: InteractivePartProps) {
      useState(() => (mounts += 1));
      parts.push(part);
      return <section />;
    }
    const ui = (tick: number) => (
      <Chat
        session={live}
        className={`chat-${tick}`}
        generativeUi={{
          intelligentUi: {
            accepts: () => true,
            parts: createMessageParts,
            render: (props) => <Block {...props} />,
          },
        }}
      />
    );
    const view = render(ui(0));
    view.rerender(ui(1));
    view.rerender(ui(2));
    expect(mounts).toBe(1);
    expect(new Set(parts).size).toBe(1);

    cleanup();
    const custom = (tick: number) => (
      <Chat
        session={live}
        className={`chat-${tick}`}
        generativeUi={{
          intelligentUi: {
            accepts: () => true,
            parts: createMessageParts,
            render: () => null,
          },
        }}
        renderMessage={(row) => {
          seen.push(row);
          return <p>{row.id}</p>;
        }}
      />
    );
    const other = render(custom(0));
    other.rerender(custom(1));
    expect(seen.length).toBeGreaterThan(1);
    expect(new Set(seen).size).toBe(1);
    expect(seen[0].presentation.parts.map((part) => part.type)).toEqual([
      'markdown',
      'interactive',
      'markdown',
    ]);
  });

  it('gives a message its block once it is authorized after first render', () => {
    const live = session([assistant(one.content, false, 'm')]);
    const ui = (trusted: ReadonlySet<string>) => (
      <Chat
        session={live}
        generativeUi={{
          intelligentUi: {
            accepts: (owner) => trusted.has(owner.id),
            parts: createMessageParts,
            render: ({ part }) => <section data-block={part.key} />,
          },
        }}
      />
    );
    const view = render(ui(new Set()));
    expect(view.container.querySelector('[data-block]')).toBeNull();
    expect(view.container.querySelector('pre')?.textContent).toContain('function Answer');
    view.rerender(ui(new Set(['m'])));
    expect(view.container.querySelectorAll('[data-block]')).toHaveLength(1);
    expect(view.container.textContent).not.toContain('function Answer');
    view.rerender(ui(new Set()));
    expect(view.container.querySelector('[data-block]')).toBeNull();
  });

  it('leaves an application projector alone', () => {
    const content = createContent();
    const accepts = vi.fn(() => true);
    const view = render(
      <Chat
        session={session([assistant(one.content, false, 'm')])}
        content={content}
        generativeUi={{
          intelligentUi: { accepts, render: () => <section data-block="" /> },
        }}
      />
    );
    expect(accepts).not.toHaveBeenCalled();
    expect(view.container.querySelector('[data-block]')).toBeNull();
    expect(view.container.querySelector('pre')?.textContent).toContain('function Answer');
  });
});

describe('MessageList presentation: the A2UI lock', () => {
  const generativeUi: MessageGenerativeUi = {
    registry,
    renderA2ui: () => <button type="button">Send</button>,
  };
  const show = (list: readonly MessageRow[], running: boolean) =>
    render(<MessageList rows={list} running={running} generativeUi={generativeUi} />).container;
  const surface = named('a2ui surface');

  it('locks an A2UI surface while a run is active and frees it after', () => {
    const list = project(surface);
    const busy = show(list, true).querySelector('[data-kind="a2ui"]');
    expect(busy?.hasAttribute('inert')).toBe(true);
    expect(busy?.getAttribute('aria-busy')).toBe('true');
    cleanup();
    const idle = show(list, false).querySelector('[data-kind="a2ui"]');
    expect(idle).not.toBeNull();
    expect(idle?.hasAttribute('inert')).toBe(false);
  });

  it('locks a row built by hand without a presentation', () => {
    const list = project(surface).map(
      ({ presentation: _presentation, ...row }) => row as MessageRow
    );
    const node = show(list, true).querySelector('[data-kind="a2ui"]');
    expect(node?.hasAttribute('inert')).toBe(true);
  });

  it('leaves a JSON Render surface and Markdown usable during a run', () => {
    const spec = show(project(named('completed spec')), true);
    expect(kinds(spec)).toEqual(['spec']);
    expect(spec.querySelector('[inert]')).toBeNull();
    cleanup();
    const text = show(project(named('plain markdown')), true);
    expect(text.textContent).toContain('Hello world.');
    expect(text.querySelector('[inert]')).toBeNull();
  });
});
