// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement, StrictMode, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Message } from '@threadplane/core';
import type { ControlSource } from '../settings';
import {
  createMessageContent,
  type AnswerUiPart as ContentPart,
} from '@threadplane/content/messages';
import {
  createMessageParts,
  type MessageParts,
} from '@threadplane/content/message-parts';
import {
  AnswerUiView,
  createAnswerUiSettings,
  AnswerUiBlock,
  answerUi,
  useAnswerUiPart,
  type AnswerUiComponents,
  type AnswerUiEvent,
  type AnswerUiPart,
  type RangeControl,
} from '../react';
import { ballFrame, dragBeforeDrawing } from '../testing/late-frame';
import { recordedBlocks, recordedTurns } from '../testing/recorded-turns';
import {
  readAnswerUiStream,
  type AnswerUiError,
  type AnswerUiHandleOptions,
  type Frame,
  type Program,
} from '../index';

function must<T>(value: T | null | undefined): T {
  if (value == null) throw Error('Missing value');
  return value;
}
const programs: Program[] = [
  { kind: 'init', selective: true, revision: 1, source: 'fixture' },
];
const slider = (value: number): Frame => ({
  revision: 1,
  nodes: [{ type: 'slider', label: 'Copies', value, min: 1, max: 100 }],
});
// Only the guest is replaced. Each answer records what it was sent.
function runtime(frame: (program: Program) => Frame = () => slider(30)) {
  const answers: {
    input: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
    fail: (error: AnswerUiError) => void;
    show: (frame: Frame) => void;
    installed: Program[];
  }[] = [];
  const loadRuntime = vi.fn(async () => ({
    readAnswerUiStream,
    createAnswerUi({ onFrame, onError }: AnswerUiHandleOptions) {
      const answer = {
        input: vi.fn(),
        dispose: vi.fn(),
        fail: onError,
        show: onFrame,
        installed: [] as Program[],
      };
      answers.push(answer);
      return {
        input: answer.input,
        dispose: answer.dispose,
        install(program: Program) {
          answer.installed.push(program);
          onFrame(frame(program));
        },
        whenFrame: () => Promise.resolve(),
      };
    },
  }));
  return { loadRuntime, answers };
}
const body =
  'function Answer() {\n  const [n, setN] = useState(2)\n  return (\n    <stack>\n      <input label="Count" type="range" min={0} max={10} value={n} onChange={setN} />\n      <text>{n * 3 + " pieces"}</text>\n    </stack>\n  )\n}';
function block(
  phase: AnswerUiPart['phase'],
  index = 0,
  source = body
): AnswerUiPart {
  return {
    type: 'answer-ui',
    key: index + ':0',
    index,
    position: 1 + 2 * index,
    epoch: 0,
    source,
    phase,
    ...(phase === 'incomplete' ? { reason: 'unclosed' as const } : {}),
  };
}
// These blocks load the real compiler. Leave room for a busy machine.
const slow = { timeout: 10000 };
const request = vi.fn();
beforeEach(() => {
  request.mockReset();
  vi.stubGlobal('fetch', request);
});
// A native slider's <output> is itself a status. These are the block's own.
const statuses = () =>
  [...document.querySelectorAll('.tp-answer-ui > [role=status]')].map(
    (el) => el.textContent
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('AnswerUiView renders a frame, sends input and fills a range with the typed override', async () => {
  const input = vi.fn();
  const seen: RangeControl[] = [];
  function Stepper(control: RangeControl) {
    seen.push(control);
    return createElement(
      'button',
      {
        type: 'button',
        'aria-label': control.label,
        disabled: control.disabled,
        onClick: () => control.change(control.value + control.step),
      },
      String(control.value)
    );
  }
  const components: AnswerUiComponents = { range: Stepper };
  const { rerender, container } = render(
    createElement(AnswerUiView, { frame: slider(30), input })
  );
  const native = screen.getByRole('slider', { name: 'Copies' });
  expect((native as HTMLInputElement).value).toBe('30');
  expect(container.querySelector('.tp-answer-ui-view')).toBeTruthy();
  expect(document.head.querySelector('style[data-tp-answer-ui]')).toBeTruthy();

  rerender(createElement(AnswerUiView, { frame: slider(30), input, components }));
  const stepper = await screen.findByRole('button', { name: 'Copies' });
  expect(screen.queryByRole('slider')).toBeNull();
  expect(stepper.textContent).toBe('30');
  act(() => stepper.click());
  expect(input).toHaveBeenLastCalledWith(0, 31);
  rerender(createElement(AnswerUiView, { frame: slider(31), input, components }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Copies' }).textContent).toBe(
      '31'
    )
  );
  // The same control across updates, one callback.
  expect(new Set(seen.map((control) => control.change)).size).toBe(1);

  // Replace the control. The old callback is inert.
  const stale = seen[0].change;
  input.mockClear();
  rerender(
    createElement(AnswerUiView, {
      frame: { revision: 2, nodes: [{ type: 'text', value: 'Done' }] },
      input,
      components,
    })
  );
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Copies' })).toBeNull()
  );
  stale(50);
  expect(input).not.toHaveBeenCalled();
});

test('AnswerUiBlock shows a skeleton, then the frame, then a failure with a local Retry', async () => {
  const h = runtime();
  const { container } = render(
    createElement(
      StrictMode,
      null,
      createElement(AnswerUiBlock, {
        source: programs,
        options: { loadRuntime: h.loadRuntime },
        labels: { retry: 'Try again' },
      })
    )
  );
  const wrapper = must(container.querySelector('.tp-answer-ui'));
  expect(wrapper.getAttribute('aria-busy')).toBe('true');
  // Words, for a person who sees no motion as well as for a screen reader.
  expect(statuses()).toEqual(['Loading interactive block']);
  expect(screen.queryByRole('slider')).toBeNull();

  const copies = await screen.findByRole('slider', { name: 'Copies' });
  await waitFor(() => expect(wrapper.getAttribute('aria-busy')).toBe('false'));
  expect(statuses()).toEqual([]);
  const answer = must(h.answers.at(-1));
  (copies as HTMLInputElement).value = '31';
  act(() => void copies.dispatchEvent(new Event('input', { bubbles: true })));
  expect(answer.input).toHaveBeenLastCalledWith(0, 31);

  // A terminal failure removes the controls and never repairs on its own.
  const before = h.answers.length;
  act(() => answer.fail({ code: 'guest-failed', revision: 1 }));
  await waitFor(() =>
    expect(statuses()).toEqual(['This interactive block is unavailable.'])
  );
  expect(screen.queryByRole('slider')).toBeNull();
  await new Promise((done) => setTimeout(done, 20));
  expect(h.answers).toHaveLength(before);

  act(() => screen.getByRole('button', { name: 'Try again' }).click());
  await screen.findByRole('slider', { name: 'Copies' });
  expect(h.answers).toHaveLength(before + 1);
  expect(statuses()).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});

test('a block whose runtime failed to load asks for a new page and offers no Retry', async () => {
  const onReload = vi.fn();
  const loadRuntime = vi.fn(() => Promise.reject(TypeError('Failed to fetch')));
  const { container } = render(
    createElement(AnswerUiBlock, {
      source: programs,
      options: { loadRuntime, onReload },
      labels: { reload: 'Load again' },
    })
  );
  const button = await screen.findByRole('button', { name: 'Load again' });
  expect(statuses()).toEqual([
    'Part of this page did not load. Reload the page to use this interactive block.',
  ]);
  expect(screen.getAllByRole('button')).toHaveLength(1);
  expect(
    must(container.querySelector('.tp-answer-ui')).getAttribute('aria-busy')
  ).toBe('false');
  fireEvent.click(button);
  expect(onReload).toHaveBeenCalledOnce();
  expect(loadRuntime).toHaveBeenCalledOnce();
});

test('a block that does not compile has no Retry, and its corrected version replaces it', async () => {
  const said = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const h = runtime();
  const show = (epoch: number, source: string) =>
    createElement(AnswerUiBlock, {
      part: { ...block('complete', 0, source), key: '0:' + epoch, epoch },
      rowId: 'a',
      options: { loadRuntime: h.loadRuntime },
    });
  const view = render(show(0, body.replace('n * 3', 'n * three')));
  await waitFor(
    () => expect(statuses()).toEqual(['This interactive block is unavailable.']),
    slow
  );
  expect(screen.queryByRole('button')).toBeNull();
  expect(said).toHaveBeenCalledOnce();
  view.rerender(show(1, body));
  await screen.findByRole('slider', { name: 'Copies' }, slow);
  expect(statuses()).toEqual([]);
  said.mockRestore();
});

test('a frame drawn after a move that it does not answer leaves the shape in the hand', async () => {
  const h = runtime(({ revision }) => ballFrame(20, revision));
  const { container } = render(
    createElement(AnswerUiBlock, {
      part: block('complete'),
      options: { loadRuntime: h.loadRuntime },
    })
  );
  await waitFor(() => {
    expect(container.querySelector('circle')).toBeTruthy();
    expect(h.answers[0].installed).toHaveLength(2);
  }, slow);
  let place = () => 0;
  await act(async () => {
    place = dragBeforeDrawing(container, () => h.answers[0].show(ballFrame(160)));
  });
  expect(h.answers[0].input).toHaveBeenCalledOnce();
  expect(place()).toBe(20);
  await act(async () => h.answers[0].show(ballFrame(40)));
  expect(place()).toBe(40);
}, 15000);

test('a part is provisional until it completes, and an incomplete part is a labelled fallback', async () => {
  const h = runtime();
  const settings = createAnswerUiSettings();
  const rendered = () => settings.rendered?.({ messages: [{ id: 'a', role: 'assistant' }] });
  const view = (phase: AnswerUiPart['phase']) => createElement(
    AnswerUiBlock,
    { part: block(phase), options: { loadRuntime: h.loadRuntime }, rowId: 'a', settings }
  );
  const { container, rerender } = render(view('closed'));
  await screen.findByRole('slider', { name: 'Copies' }, slow);
  const wrapper = must(container.querySelector('.tp-answer-ui'));
  // Closed, with the run still going: live, and announced as not final.
  expect(wrapper.getAttribute('aria-busy')).toBe('true');
  expect(wrapper.getAttribute('data-phase')).toBe('closed');
  expect(rendered()).toBeUndefined();
  rerender(view('complete'));
  await waitFor(() => expect(wrapper.getAttribute('aria-busy')).toBe('false'));
  await waitFor(() => expect(rendered()?.controls).toEqual(['number']));
  expect(h.answers).toHaveLength(1);

  rerender(view('incomplete'));
  await waitFor(() =>
    expect(statuses()).toEqual(['This interactive block did not finish.'])
  );
  expect(rendered()).toBeUndefined();
  expect(screen.queryByRole('slider')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
  expect(request).not.toHaveBeenCalled();
}, 30000);

test('two blocks mounted from two parts are independent', async () => {
  const h = runtime((program) => ({
    revision: program.revision,
    nodes: [{ type: 'slider', label: 'Count', value: 2, min: 0, max: 10 }],
  }));
  const options = { loadRuntime: h.loadRuntime };
  const view = (second: AnswerUiPart): ReactNode =>
    createElement(
      'div',
      null,
      createElement(
        'section',
        { 'aria-label': 'first' },
        createElement(AnswerUiBlock, { part: block('complete', 0), options })
      ),
      createElement(
        'section',
        { 'aria-label': 'second' },
        createElement(AnswerUiBlock, { part: second, options })
      )
    );
  const { rerender } = render(view(block('complete', 1)));
  await waitFor(() => expect(screen.getAllByRole('slider')).toHaveLength(2), slow);
  expect(h.answers).toHaveLength(2);
  const [first, second] = h.answers;
  const sliders = screen.getAllByRole('slider') as HTMLInputElement[];
  sliders[1].value = '7';
  act(
    () => void sliders[1].dispatchEvent(new Event('input', { bubbles: true }))
  );
  expect(second.input).toHaveBeenCalledWith(0, 7);
  expect(first.input).not.toHaveBeenCalled();
  // A broken neighbor leaves the other block working.
  act(() => second.fail({ code: 'guest-failed', revision: 1 }));
  await waitFor(() => expect(statuses()).toHaveLength(1));
  expect(screen.getAllByRole('slider')).toEqual([sliders[0]]);
  sliders[0].value = '3';
  act(
    () => void sliders[0].dispatchEvent(new Event('input', { bubbles: true }))
  );
  expect(first.input).toHaveBeenCalledWith(0, 3);
  expect(first.dispose).not.toHaveBeenCalled();
  // The second block ends unfinished. The first is not touched.
  rerender(view(block('incomplete', 1)));
  await waitFor(() =>
    expect(statuses()).toEqual(['This interactive block did not finish.'])
  );
  expect(screen.getAllByRole('slider')).toEqual([sliders[0]]);
  expect(h.answers).toHaveLength(2);
  expect(request).not.toHaveBeenCalled();
}, 30000);

// The slot of stock React chat. The chat depends on this package, so nothing
// here imports it, and its own type tests hold the slot to the real type.
interface ChatSlot {
  readonly accepts?: (message: Message) => boolean;
  readonly parts?: () => MessageParts;
  readonly render: (props: {
    readonly part: ContentPart;
    readonly message: Message;
    readonly labels: ChatSlotLabels;
  }) => ReactNode;
  readonly labels?: Partial<ChatSlotLabels>;
}
interface ChatSlotLabels {
  readonly incomplete: string;
  readonly unavailable: string;
  readonly retry: string;
  readonly waiting: string;
  readonly run: string;
}

test('answerUi needs no options, and then leaves the decision to chat', () => {
  for (const slot of [answerUi(), answerUi({}), answerUi({ accepts: undefined })])
    // No key at all: chat reads its presence.
    expect(Object.keys(slot)).toEqual(['render']);
  const chat: ChatSlot = answerUi();
  expect(chat.accepts).toBeUndefined();
  const labelled: ChatSlot = answerUi({
    labels: { waiting: 'From before', run: 'Start', loading: 'Wait' },
  });
  // Chat shows these two before it creates a renderer.
  expect(labelled.labels).toEqual({ waiting: 'From before', run: 'Start' });
  expect(Object.keys(labelled).sort()).toEqual(['labels', 'render']);
  const eager: ChatSlot = answerUi({ parts: createMessageParts });
  expect(eager.parts).toBe(createMessageParts);
});

test('answerUi returns the chat slot and loads the renderer on the first block', async () => {
  const h = runtime();
  const accepts = vi.fn((message: { readonly id: string }) => message.id === 'a');
  const slot = answerUi({
    accepts,
    labels: { retry: 'Again' },
    options: { loadRuntime: h.loadRuntime },
  });
  expect(Object.keys(slot).sort()).toEqual(['accepts', 'labels', 'render']);
  expect(slot.accepts).toBe(accepts);
  expect(slot.labels).toEqual({ retry: 'Again' });
  expect(Object.keys(answerUi({ accepts })).sort()).toEqual([
    'accepts',
    'render',
  ]);
  // Exactly what stock React chat takes.
  const chat: ChatSlot = slot;
  const direct: ChatSlot = answerUi({
    accepts: (message) => message.id === 'a',
  });
  expect(chat.render).toBe(slot.render);
  expect(direct.accepts?.({ id: 'a' } as Message)).toBe(true);
  // A host that needs blocks in its first render hands over the tracker
  // factory, and chat receives that function as the slot's `parts`.
  const first = answerUi({ accepts, parts: createMessageParts });
  expect(Object.keys(first).sort()).toEqual(['accepts', 'parts', 'render']);
  expect(first.parts).toBe(createMessageParts);
  const eager: ChatSlot = first;
  expect(eager.parts).toBe(createMessageParts);
  // Anything that is not a tracker factory is refused by chat's own type.
  // @ts-expect-error a string is not a block tracker
  const wrong: ChatSlot = answerUi({ accepts, parts: () => 'no' });
  expect(wrong.parts).toBeDefined();
  // Registering loads no runtime.
  expect(h.loadRuntime).not.toHaveBeenCalled();

  const labels = {
    incomplete: 'Unfinished',
    unavailable: 'Broken',
    retry: 'Again',
  };
  const message = { id: 'a' } as Message;
  const { container } = render(
    slot.render({ part: block('complete') as ContentPart, message, labels })
  );
  // Suspended on the lazy renderer: a placeholder, no controls yet. The style
  // sheet comes with the renderer, so it reads and keeps its room without one,
  // and only the block that follows announces the wait.
  const waiting = must(
    container.querySelector<HTMLElement>('[aria-busy="true"]')
  );
  expect(waiting.textContent).toBe('Loading interactive block');
  expect(waiting.style.minHeight).toBe('96px');
  expect(statuses()).toEqual([]);
  expect(screen.queryByRole('slider')).toBeNull();
  await screen.findByRole('slider', { name: 'Copies' }, { timeout: 5000 });
  act(() => h.answers[0].fail({ code: 'guest-failed', revision: 1 }));
  await waitFor(() => expect(statuses()).toEqual(['Broken']));
  expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});

// A runtime that records what each answer was created with.
function recording() {
  const created: AnswerUiHandleOptions[] = [];
  const prepareAnswerUi = vi.fn();
  const loadRuntime = vi.fn(async () => ({
    readAnswerUiStream,
    prepareAnswerUi,
    createAnswerUi(options: AnswerUiHandleOptions) {
      created.push(options);
      return {
        input: vi.fn(),
        dispose: vi.fn(),
        install: (program: Program) => options.onFrame(slider(program.revision)),
        whenFrame: () => Promise.resolve(),
      };
    },
  }));
  return { created, loadRuntime, prepareAnswerUi };
}
test('the first block of a registration starts the runtime and the engine as chat hands it over', async () => {
  const h = recording();
  const slot = answerUi({
    accepts: () => true,
    options: { loadRuntime: h.loadRuntime },
  });
  const labels = { incomplete: 'i', unavailable: 'u', retry: 'r' };
  const message = { id: 'a' } as Message;
  // A block that did not finish has nothing to run.
  slot.render({ part: block('incomplete') as ContentPart, message, labels });
  expect(h.loadRuntime).not.toHaveBeenCalled();
  // The fence has only opened. Nothing is mounted, so no block has started:
  // this is the registration, ahead of the renderer it is about to load.
  slot.render({ part: block('streaming', 0, '') as ContentPart, message, labels });
  expect(h.loadRuntime).toHaveBeenCalledOnce();
  await waitFor(() =>
    expect(h.prepareAnswerUi).toHaveBeenCalledWith({ compact: false })
  );
  // Once for a registration, however many blocks follow.
  slot.render({ part: block('streaming', 1, '') as ContentPart, message, labels });
  expect(h.loadRuntime).toHaveBeenCalledOnce();
  expect(h.prepareAnswerUi).toHaveBeenCalledOnce();
  expect(h.created).toHaveLength(0);
  expect(request).not.toHaveBeenCalled();
}, 30000);

test.each([
  [undefined, true],
  ['managed', true],
  ['visible', true],
  ['pooled', true],
  ['always', false],
] as const)(
  'a chat block with workers %s watches its own element: %s',
  async (workers, watched) => {
    const h = recording();
    const slot = answerUi({
      accepts: () => true,
      options: { loadRuntime: h.loadRuntime, ...(workers ? { workers } : {}) },
    });
    const { container } = render(
      slot.render({
        part: block('complete') as ContentPart,
        message: { id: 'a' } as Message,
        labels: { incomplete: 'i', unavailable: 'u', retry: 'r' },
      })
    );
    await screen.findByRole('slider', { name: 'Copies' }, slow);
    expect(h.created).toHaveLength(1);
    expect(h.created[0].target).toBe(
      watched ? must(container.querySelector('.tp-answer-ui')) : undefined
    );
  },
  30000
);

test('changing an inline observer leaves the current guest running', async () => {
  const h = runtime();
  const events: string[] = [];
  const element = () => createElement(AnswerUiBlock, {
    source: programs,
    options: { loadRuntime: h.loadRuntime, onEvent: event => { events.push(event.type); } },
  });
  const view = render(element());
  await waitFor(() => expect(events).toContain('ready'));
  view.rerender(element());
  await act(() => Promise.resolve());
  expect(h.answers).toHaveLength(1);
  view.unmount();
  await Promise.resolve();
  expect(events).toEqual(['start', 'first-frame', 'ready', 'disposed']);
});

test('enabling and disabling observation keeps the edited answer and reads its source once', async () => {
  const h = recording();
  const events: string[] = [];
  const onEvent = (event: AnswerUiEvent) => events.push(event.type);
  const source = vi.fn(() => new Response(
    JSON.stringify({ type: 'program', program: programs[0] }) + '\n' +
    JSON.stringify({ type: 'done', revision: 1 }) + '\n'
  ));
  const element = (observe: boolean) => createElement(AnswerUiBlock, {
    source,
    options: { loadRuntime: h.loadRuntime, onEvent: observe ? onEvent : undefined },
  });
  const view = render(element(false));
  const range = await screen.findByRole('slider', { name: 'Copies' });
  fireEvent.input(range, { target: { value: '40' } });
  act(() => h.created[0].onFrame(slider(40)));

  view.rerender(element(true));
  await act(async () => h.created[0].onPhase?.('suspended'));
  view.rerender(element(false));
  await act(async () => h.created[0].onPhase?.('restoring'));

  expect(source).toHaveBeenCalledOnce();
  expect(h.created).toHaveLength(1);
  expect((screen.getByRole('slider') as HTMLInputElement).value).toBe('40');
  expect(events).toEqual(['suspended']);
});

test('replacing the source and observer delivers disposal to the previous observer', async () => {
  const h = runtime();
  const first: string[] = [];
  const second: string[] = [];
  const element = (events: string[]) => createElement(AnswerUiBlock, {
    source: [...programs],
    options: {
      loadRuntime: h.loadRuntime,
      onEvent: event => { events.push(event.type); },
    },
  });
  const view = render(element(first));
  await waitFor(() => expect(first).toContain('ready'));
  view.rerender(element(second));
  await waitFor(() => expect(second).toContain('ready'));
  expect(first).toEqual(['start', 'first-frame', 'ready', 'disposed']);
  expect(second).toEqual(['start', 'first-frame', 'ready']);
});

test('the recorded two-block turn mounts one independent block per part', async () => {
  const { turns } = JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, '../../../../fixtures/generative-ui/turns.json'),
      'utf8'
    )
  ) as {
    turns: {
      content: string;
      role: string;
      phase: string;
      authorized: boolean;
      expect: { phases?: string[] };
    }[];
  };
  const turn = turns.find(
    (t) =>
      t.authorized &&
      t.phase === 'complete' &&
      t.expect.phases?.length === 2 &&
      t.expect.phases.every((phase) => phase === 'complete')
  );
  if (!turn) throw Error('The fixture has no completed two-block turn');
  const message = {
    id: 'm1',
    role: 'assistant',
    content: turn.content,
    delivery: { phase: 'complete', outcome: 'success', generation: 'g' },
  } as unknown as Message;
  // One projection, as a server render makes: the tracker is handed in.
  const projector = createMessageContent({
    answerUi: () => true,
    parts: createMessageParts,
  });
  const [row] = projector.project({
    messages: [message],
    toolCalls: [],
  } as unknown as Parameters<typeof projector.project>[0]);
  const parts = row.presentation.parts.filter(
    (part): part is ContentPart => part.type === 'answer-ui'
  );
  expect(parts).toHaveLength(2);
  const h = runtime((program) => ({
    revision: program.revision,
    nodes: [{ type: 'button', label: 'Go', disabled: false }],
  }));
  const slot = answerUi({
    accepts: () => true,
    options: { loadRuntime: h.loadRuntime },
  });
  const labels = { incomplete: 'i', unavailable: 'u', retry: 'r' };
  render(
    createElement(
      'div',
      null,
      ...parts.map((part) =>
        createElement('div', { key: part.key }, slot.render({ part, message, labels }))
      )
    )
  );
  await waitFor(
    () => expect(screen.getAllByRole('button', { name: 'Go' })).toHaveLength(2),
    { timeout: 5000 }
  );
  expect(h.answers).toHaveLength(2);
  act(() => screen.getAllByRole('button', { name: 'Go' })[0].click());
  expect(h.answers[0].input).toHaveBeenCalledWith(0, 1);
  expect(h.answers[1].input).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

// The frame names the block it came from, so a stale guest is visible.
// Blocks are installed one after another, and a later revision of a block
// carries only what it adds.
let label = 'Count';
const named = (program: Program): Frame => {
  if (program.revision === 1)
    label = program.source.includes('Total') ? 'Total' : 'Count';
  return {
    revision: program.revision,
    nodes: [{ type: 'slider', label, value: 2, min: 0, max: 10 }],
  };
};
const other = body.replace('Count', 'Total');

test('one mounted block handed a block of another message under the same key starts that block', async () => {
  const h = runtime(named);
  const options = { loadRuntime: h.loadRuntime };
  const { rerender } = render(
    createElement(AnswerUiBlock, { part: block('complete'), options })
  );
  await screen.findByRole('slider', { name: 'Count' }, slow);
  expect(h.answers).toHaveLength(1);
  // A new snapshot of the same block keeps the guest.
  rerender(
    createElement(AnswerUiBlock, { part: block('complete'), options })
  );
  await new Promise((done) => setTimeout(done, 20));
  expect(h.answers).toHaveLength(1);

  // Message B, block 0:0. Different text and no row: a new guest, B's controls.
  rerender(
    createElement(AnswerUiBlock, {
      part: block('complete', 0, other),
      options,
    })
  );
  await screen.findByRole('slider', { name: 'Total' }, slow);
  expect(screen.queryByRole('slider', { name: 'Count' })).toBeNull();
  expect(h.answers).toHaveLength(2);
  expect(h.answers[0].dispose).toHaveBeenCalled();
  expect(statuses()).toEqual([]);

  // Equal text in another row is still another block.
  rerender(
    createElement(AnswerUiBlock, {
      part: block('complete', 0, other),
      rowId: 'm3',
      options,
    })
  );
  await waitFor(() => expect(h.answers).toHaveLength(3), slow);
  expect(h.answers[1].dispose).toHaveBeenCalled();
  await screen.findByRole('slider', { name: 'Total' }, slow);

  // A streaming block replaced by another message's block does not fail.
  rerender(
    createElement(AnswerUiBlock, {
      part: block('streaming', 0, other.slice(0, 120)),
      rowId: 'm4',
      options,
    })
  );
  rerender(
    createElement(AnswerUiBlock, {
      part: block('complete', 0, body),
      rowId: 'm5',
      options,
    })
  );
  await screen.findByRole('slider', { name: 'Count' }, slow);
  expect(statuses()).toEqual([]);
  expect(request).not.toHaveBeenCalled();
}, 30000);

test('focus stays in a block that a correction replaces, and nowhere else is it taken from', async () => {
  const h = runtime();
  const slot = answerUi({
    accepts: () => true,
    options: { loadRuntime: h.loadRuntime },
  });
  const labels = { incomplete: 'i', unavailable: 'u', retry: 'Retry' };
  // Its worker is lost, which another attempt can mend.
  const lose = () =>
    act(() => must(h.answers.at(-1)).fail({ code: 'worker-failed', revision: 1 }));
  // As the message list does: one owner for each part key, under its row.
  const row = (id: string, epoch: number, source: string) =>
    createElement(
      'div',
      null,
      createElement('textarea', { 'aria-label': 'Message' }),
      createElement(
        'section',
        { key: id + epoch },
        slot.render({
          part: { ...block('closed', 1, source), key: '1:' + epoch, epoch } as ContentPart,
          message: { id } as Message,
          labels,
        })
      )
    );
  const retry = () => screen.findByRole('button', { name: 'Retry' }, slow);
  const answer = () => document.querySelector<HTMLElement>('.tp-answer-ui');
  const view = render(row('a', 0, body));
  await screen.findByRole('slider', { name: 'Copies' }, slow);
  lose();
  (await retry()).focus();
  view.rerender(row('a', 1, body));
  expect(document.activeElement).toBe(answer());
  await screen.findByRole('slider', { name: 'Copies' }, slow);
  expect(document.activeElement).toBe(answer());
  // The block is a place to start from, not another tab stop.
  screen.getByRole('slider').focus();
  expect(answer()?.hasAttribute('tabindex')).toBe(false);

  // Pressing Retry takes the button away and leaves the focus in the block.
  view.rerender(row('a', 2, body));
  await screen.findByRole('slider', { name: 'Copies' }, slow);
  lose();
  const button = await retry();
  button.focus();
  fireEvent.click(button);
  expect(document.activeElement).toBe(answer());
  view.rerender(row('a', 3, body));
  expect(document.activeElement).toBe(answer());

  // Someone who has moved on is left alone, also with nothing focused.
  const message = screen.getByRole('textbox', { name: 'Message' });
  for (const leave of [() => message.focus(), () => screen.getByRole('slider').blur()]) {
    view.rerender(row('a', 4, body));
    (await screen.findByRole('slider', { name: 'Copies' }, slow)).focus();
    leave();
    const before = document.activeElement;
    await act(async () => undefined);
    view.rerender(row('a', 5, body));
    expect(document.activeElement).toBe(before);
  }
  // Another message is not a replacement, and nor is the same block again.
  for (const [id, epoch] of [['b', 6], ['a', 0]] as const) {
    view.rerender(row('a', 0, body));
    (await screen.findByRole('slider', { name: 'Copies' }, slow)).focus();
    view.rerender(createElement('div'));
    view.rerender(row(id, epoch, body));
    expect(document.activeElement).toBe(document.body);
  }
}, 60000);

test('useAnswerUiPart and the chat registration key a block by its row', async () => {
  const h = runtime(named);
  const options = { loadRuntime: h.loadRuntime };
  function Custom({ part, rowId }: { part: AnswerUiPart; rowId: string }) {
    const { frame, input } = useAnswerUiPart(part, { ...options, rowId });
    return createElement(AnswerUiView, { frame, input });
  }
  const first = block('complete');
  const view = render(createElement(Custom, { part: first, rowId: 'a' }));
  await screen.findByRole('slider', { name: 'Count' }, slow);
  view.rerender(createElement(Custom, { part: first, rowId: 'b' }));
  await waitFor(() => expect(h.answers).toHaveLength(2), slow);
  expect(h.answers[0].dispose).toHaveBeenCalled();
  view.unmount();

  const slot = answerUi({ accepts: () => true, options });
  const labels = { incomplete: 'i', unavailable: 'u', retry: 'r' };
  const part = block('complete') as ContentPart;
  const chat = render(
    slot.render({ part, message: { id: 'a' } as Message, labels })
  );
  await screen.findByRole('slider', { name: 'Count' }, slow);
  expect(h.answers).toHaveLength(3);
  chat.rerender(
    slot.render({ part, message: { id: 'b' } as Message, labels })
  );
  await waitFor(() => expect(h.answers).toHaveLength(4), slow);
  expect(h.answers[2].dispose).toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
}, 30000);

test('the style sheet and its installer are exported for a strict style policy', async () => {
  const entry = await import('../react');
  const styles = await import('./styles');
  expect(entry.answerUiStyles).toBe(styles.answerUiStyles);
  expect(entry.installAnswerUiStyles).toBe(styles.installAnswerUiStyles);
  expect(entry.answerUiStyles).toContain('.tp-answer-ui__skeleton');
});

// Both frameworks read the same recording and must show the same thing.
test.each(recordedTurns)(
  'recorded turn "$name" renders what the recording says',
  async (turn) => {
    const { message, blocks } = recordedBlocks(turn);
    expect(blocks.map((part) => part.phase)).toEqual(turn.expect.phases ?? []);
    const h = runtime((program) => ({
      revision: program.revision,
      nodes: [{ type: 'button', label: 'Go', disabled: false }],
    }));
    const slot = answerUi({
      accepts: () => true,
      options: { loadRuntime: h.loadRuntime },
    });
    const labels = { incomplete: 'Unfinished', unavailable: 'Broken', retry: 'Again' };
    const { container } = render(
      createElement(
        'div',
        null,
        ...blocks.map((part) =>
          createElement('div', { key: part.key }, slot.render({ part, message, labels }))
        )
      )
    );
    const live = blocks.filter((part) => part.phase === 'complete').length;
    const unfinished = blocks.filter((part) => part.phase === 'incomplete');
    await waitFor(() => {
      expect(screen.queryAllByRole('button', { name: 'Go' })).toHaveLength(live);
      expect(statuses()).toEqual(unfinished.map(() => 'Unfinished'));
    }, slow);
    await new Promise((done) => setTimeout(done, 20));
    // A guest runs for a finished block and for nothing else.
    expect(h.answers.filter((answer) => answer.installed.length)).toHaveLength(live);
    expect(screen.queryAllByRole('button')).toHaveLength(live);
    expect(container.querySelectorAll('.tp-answer-ui')).toHaveLength(blocks.length);
    if (!blocks.length) expect(h.loadRuntime).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  },
  30000
);

test('Strict Mode mounts a single automatic reporter and releases it on a session switch', async () => {
  const h = runtime();
  const slot = answerUi<Message>({ options: { loadRuntime: h.loadRuntime } });
  const part = block('complete', 0, body.replace('Count', 'Copies'));
  const message: Message = {
    id: 'a', role: 'assistant', content: 'Prose.\n\n```answer-ui-v1\n' + part.source + '\n```',
    delivery: { phase: 'complete', outcome: 'success', generation: 'g' },
  };
  const turn = { mode: 'answer-ui', turnId: 'u', messages: [message] };
  const mounted = new Set<ControlSource>();
  const hook = {
    version: 1,
    register(source: ControlSource) {
      mounted.add(source);
      return () => mounted.delete(source);
    },
  };
  const row = (answerUiControls?: unknown) => createElement(StrictMode, null, slot.render({
    part, message, answerUiControls,
    labels: { incomplete: 'i', unavailable: 'u', retry: 'r' },
  }));
  const { rerender, unmount } = render(row(hook));
  const range = await screen.findByRole('slider', { name: 'Copies' }, slow);
  await waitFor(() => expect(mounted.size).toBe(1), slow);
  fireEvent.input(range, { target: { value: '40' } });
  act(() => must(h.answers.at(-1)).show({ ...slider(40), revision: 2 }));
  const [source] = mounted;
  await waitFor(() => expect(source.capture(turn)?.settings).toEqual([
    { message: 'a', block: 0, controls: [{ label: 'Copies', value: 40, saidSince: 0 }] },
  ]), slow);
  rerender(row());
  expect(mounted.size).toBe(0);
  expect(source.capture(turn)).toBeUndefined();
  rerender(row(hook));
  expect(mounted.size).toBe(1);
  expect([...mounted][0].capture(turn)?.settings).toEqual([]);
  unmount();
  expect(mounted.size).toBe(0);
  expect(request).not.toHaveBeenCalled();
}, 30000);

test('a used block is listed with its values until it starts over or leaves, and nothing is sent', async () => {
  const settings = createAnswerUiSettings();
  const h = runtime();
  const slot = answerUi<Message>({
    accepts: () => true,
    settings,
    options: { loadRuntime: h.loadRuntime },
  });
  const row = (id: string) =>
    createElement(
      StrictMode,
      null,
      slot.render({
        part: block('complete'),
        message: { id } as Message,
        labels: { incomplete: 'i', unavailable: 'u', retry: 'r' },
      })
    );
  const { rerender, unmount } = render(row('a1'));
  await screen.findByRole('slider', { name: 'Copies' }, slow);
  const rendered = (id: string) => settings.rendered?.({ messages: [{ id, role: 'assistant' }] });
  await waitFor(() => expect(rendered('a1')?.controls).toEqual(['number']), slow);
  expect(settings.read()).toEqual([]);
  const use = () =>
    fireEvent.input(screen.getByRole('slider', { name: 'Copies' }), {
      target: { value: '40' },
    });
  use();
  expect(settings.read()).toEqual([
    { message: 'a1', block: 0, controls: [{ label: 'Copies', value: 30 }], shows: [] },
  ]);
  // The same key in another message is another block.
  rerender(row('a2'));
  await screen.findByRole('slider', { name: 'Copies' }, slow);
  expect(rendered('a1')).toBeUndefined();
  await waitFor(() => expect(rendered('a2')?.controls).toEqual(['number']), slow);
  expect(settings.read()).toEqual([]);
  use();
  expect(settings.read().map((b) => b.message)).toEqual(['a2']);
  unmount();
  expect(settings.read()).toEqual([]);
  expect(rendered('a2')).toBeUndefined();
  expect(request).not.toHaveBeenCalled();
});

test('a clock update after an ignored press is not a result of that press', async () => {
  const settings = createAnswerUiSettings();
  const turn = { messages: [{ id: 'a', role: 'assistant' }] };
  const counter = (value: string): Frame => ({
    revision: 1,
    nodes: [{ type: 'button', label: 'Add', disabled: false }, { type: 'text', value }],
  });
  const initial = counter('0');
  const h = runtime(() => initial);
  render(createElement(AnswerUiBlock, {
    part: block('complete'), rowId: 'a', settings, options: { loadRuntime: h.loadRuntime },
  }));
  const changed = () => settings.rendered?.(turn)?.changed;
  await waitFor(() => expect(changed()).toBe(false), slow);
  const add = screen.getByRole('button', { name: 'Add' });
  fireEvent.click(add);
  act(() => h.answers[0].show(initial));
  act(() => h.answers[0].show(counter('1')));
  expect(changed()).toBe(false);
  fireEvent.click(add);
  act(() => h.answers[0].show(counter('2')));
  expect(changed()).toBe(true);
});

test('a control the person moved says how many messages came after', async () => {
  const settings = createAnswerUiSettings();
  const h = recording();
  render(
    createElement(AnswerUiBlock, {
      part: block('complete'),
      rowId: 'a1',
      settings,
      options: { loadRuntime: h.loadRuntime },
    })
  );
  const range = (await screen.findByRole('slider', { name: 'Copies' }, slow)) as HTMLInputElement;
  range.value = '40';
  range.dispatchEvent(new Event('input', { bubbles: true }));
  act(() => must(h.created.at(-1)).onFrame({ ...slider(40), revision: 2 }));
  const turn = { messages: [{ role: 'assistant', id: 'a1' }] };
  await waitFor(() => expect(settings.rendered?.(turn)?.changed).toBe(true), slow);
  const said = (id: string) => ({ id, role: 'user' });
  const controls = (...messages: ReturnType<typeof said>[]) =>
    settings.read({ messages }).flatMap((block) => block.controls);
  expect(controls(said('u1'))).toEqual([{ label: 'Copies', value: 40, saidSince: 0 }]);
  expect(controls(said('u1'), said('u2'))).toEqual([{ label: 'Copies', value: 40, saidSince: 1 }]);
  expect(request).not.toHaveBeenCalled();
});

test('a block says beside the control that a change was undone, in chat and alone, unless told not to', async () => {
  const text = () => document.querySelector('.tp-answer-ui__notice')?.textContent;
  const mounts = (notices?: boolean) => {
    const h = recording();
    const options = { loadRuntime: h.loadRuntime };
    const labels = { wentBack: 'Zurück auf {value}.' };
    const slot = answerUi({ accepts: () => true, labels, notices, options });
    return [
      [h, createElement(AnswerUiBlock, { source: programs, labels, notices, options })],
      [
        h,
        slot.render({
          part: block('complete') as ContentPart,
          message: { id: 'a' } as Message,
          labels: { incomplete: '', unavailable: '', retry: '' },
        }),
      ],
    ] as const;
  };
  for (const notices of [undefined, false])
    for (const [h, node] of mounts(notices)) {
      const { unmount } = render(createElement(StrictMode, null, node));
      const range = await screen.findByRole('slider', { name: 'Copies' }, slow);
      fireEvent.input(range, { target: { value: '9' } });
      const answer = must(h.created.at(-1));
      act(() => {
        answer.onFrame({ ...slider(2), revision: 2 });
        answer.onInputRejected?.({ code: 'constraint', index: 0, revision: 2 });
      });
      expect(text()).toBe(notices === false ? undefined : 'Zurück auf 2.');
      unmount();
    }
  expect(request).not.toHaveBeenCalled();
});
