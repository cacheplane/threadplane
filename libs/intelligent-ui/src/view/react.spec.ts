// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement, StrictMode, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { MessageGenerativeUi } from '@threadplane/react/chat';
import type { Message } from '@threadplane/core';
import {
  createMessageContent,
  type InteractivePart as ContentPart,
} from '@threadplane/content/messages';
import { createMessageParts } from '@threadplane/content/message-parts';
import {
  AnswerView,
  createAnswerSettings,
  IntelligentAnswer,
  intelligentUi,
  usePartAnswer,
  type AnswerComponents,
  type InteractivePart,
  type RangeControl,
} from '../react';
import { recordedBlocks, recordedTurns } from '../testing/recorded-turns';
import {
  readAnswerStream,
  type AnswerError,
  type AnswerOptions,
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
    fail: (error: AnswerError) => void;
    installed: Program[];
  }[] = [];
  const loadRuntime = vi.fn(async () => ({
    readAnswerStream,
    createAnswer({ onFrame, onError }: AnswerOptions) {
      const answer = {
        input: vi.fn(),
        dispose: vi.fn(),
        fail: onError,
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
  phase: InteractivePart['phase'],
  index = 0,
  source = body
): InteractivePart {
  return {
    type: 'interactive',
    key: index + ':0',
    index,
    position: 1 + 2 * index,
    epoch: 0,
    source,
    phase,
    ...(phase === 'incomplete' ? { reason: 'delivery' as const } : {}),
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
  [...document.querySelectorAll('.tp-answer__status[role=status]')].map(
    (el) => el.textContent
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('AnswerView renders a frame, sends input and fills a range with the typed override', async () => {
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
  const components: AnswerComponents = { range: Stepper };
  const { rerender, container } = render(
    createElement(AnswerView, { frame: slider(30), input })
  );
  const native = screen.getByRole('slider', { name: 'Copies' });
  expect((native as HTMLInputElement).value).toBe('30');
  expect(container.querySelector('.tp-answer-view')).toBeTruthy();
  expect(document.head.querySelector('style[data-tp-answer]')).toBeTruthy();

  rerender(createElement(AnswerView, { frame: slider(30), input, components }));
  const stepper = await screen.findByRole('button', { name: 'Copies' });
  expect(screen.queryByRole('slider')).toBeNull();
  expect(stepper.textContent).toBe('30');
  act(() => stepper.click());
  expect(input).toHaveBeenLastCalledWith(0, 31);
  rerender(createElement(AnswerView, { frame: slider(31), input, components }));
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
    createElement(AnswerView, {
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

test('IntelligentAnswer shows a skeleton, then the frame, then a failure with a local Retry', async () => {
  const h = runtime();
  const { container } = render(
    createElement(
      StrictMode,
      null,
      createElement(IntelligentAnswer, {
        source: programs,
        options: { loadRuntime: h.loadRuntime },
        labels: { retry: 'Try again' },
      })
    )
  );
  const wrapper = must(container.querySelector('.tp-answer'));
  expect(wrapper.getAttribute('aria-busy')).toBe('true');
  expect(
    screen.getByRole('status', { name: 'Loading interactive block' })
  ).toBeTruthy();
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

test('a part is provisional until it completes, and an incomplete part is a labelled fallback', async () => {
  const h = runtime();
  const options = { loadRuntime: h.loadRuntime };
  const { container, rerender } = render(
    createElement(IntelligentAnswer, { part: block('closed'), options })
  );
  await screen.findByRole('slider', { name: 'Copies' }, slow);
  const wrapper = must(container.querySelector('.tp-answer'));
  // Closed, with the run still going: live, and announced as not final.
  expect(wrapper.getAttribute('aria-busy')).toBe('true');
  expect(wrapper.getAttribute('data-phase')).toBe('closed');
  rerender(
    createElement(IntelligentAnswer, { part: block('complete'), options })
  );
  await waitFor(() => expect(wrapper.getAttribute('aria-busy')).toBe('false'));
  expect(h.answers).toHaveLength(1);

  rerender(
    createElement(IntelligentAnswer, { part: block('incomplete'), options })
  );
  await waitFor(() =>
    expect(statuses()).toEqual(['This interactive block did not finish.'])
  );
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
  const view = (second: InteractivePart): ReactNode =>
    createElement(
      'div',
      null,
      createElement(
        'section',
        { 'aria-label': 'first' },
        createElement(IntelligentAnswer, { part: block('complete', 0), options })
      ),
      createElement(
        'section',
        { 'aria-label': 'second' },
        createElement(IntelligentAnswer, { part: second, options })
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

test('intelligentUi returns the chat slot and loads the renderer on the first block', async () => {
  const h = runtime();
  const accepts = vi.fn((message: { readonly id: string }) => message.id === 'a');
  const slot = intelligentUi({
    accepts,
    labels: { retry: 'Again' },
    options: { loadRuntime: h.loadRuntime },
  });
  expect(Object.keys(slot).sort()).toEqual(['accepts', 'labels', 'render']);
  expect(slot.accepts).toBe(accepts);
  expect(slot.labels).toEqual({ retry: 'Again' });
  expect(Object.keys(intelligentUi({ accepts })).sort()).toEqual([
    'accepts',
    'render',
  ]);
  // Exactly what stock React chat takes.
  const chat: NonNullable<MessageGenerativeUi['intelligentUi']> = slot;
  const direct: MessageGenerativeUi = {
    intelligentUi: intelligentUi({ accepts: (message) => message.id === 'a' }),
  };
  expect(chat.render).toBe(slot.render);
  expect(direct.intelligentUi).toBeDefined();
  // A host that needs blocks in its first render hands over the tracker
  // factory, and chat receives that function as the slot's `parts`.
  const first = intelligentUi({ accepts, parts: createMessageParts });
  expect(Object.keys(first).sort()).toEqual(['accepts', 'parts', 'render']);
  expect(first.parts).toBe(createMessageParts);
  const eager: MessageGenerativeUi = { intelligentUi: first };
  expect(eager.intelligentUi?.parts).toBe(createMessageParts);
  // Anything that is not a tracker factory is refused by chat's own type.
  const wrong: MessageGenerativeUi = {
    // @ts-expect-error a string is not a block tracker
    intelligentUi: intelligentUi({ accepts, parts: () => 'no' }),
  };
  expect(wrong.intelligentUi?.parts).toBeDefined();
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
  // Suspended on the lazy renderer: a placeholder, no controls yet.
  expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
  expect(screen.queryByRole('slider')).toBeNull();
  await screen.findByRole('slider', { name: 'Copies' }, { timeout: 5000 });
  act(() => h.answers[0].fail({ code: 'guest-failed', revision: 1 }));
  await waitFor(() => expect(statuses()).toEqual(['Broken']));
  expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});

// A runtime that records what each answer was created with.
function recording() {
  const created: AnswerOptions[] = [];
  const prepareAnswers = vi.fn();
  const loadRuntime = vi.fn(async () => ({
    readAnswerStream,
    prepareAnswers,
    createAnswer(options: AnswerOptions) {
      created.push(options);
      return {
        input: vi.fn(),
        dispose: vi.fn(),
        install: (program: Program) => options.onFrame(slider(program.revision)),
        whenFrame: () => Promise.resolve(),
      };
    },
  }));
  return { created, loadRuntime, prepareAnswers };
}
test('the first block of a registration starts the runtime and the engine as chat hands it over', async () => {
  const h = recording();
  const slot = intelligentUi({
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
    expect(h.prepareAnswers).toHaveBeenCalledWith({ compact: false })
  );
  // Once for a registration, however many blocks follow.
  slot.render({ part: block('streaming', 1, '') as ContentPart, message, labels });
  expect(h.loadRuntime).toHaveBeenCalledOnce();
  expect(h.prepareAnswers).toHaveBeenCalledOnce();
  expect(h.created).toHaveLength(0);
  expect(request).not.toHaveBeenCalled();
}, 30000);

test.each([
  [undefined, true],
  ['managed', true],
  ['pooled', true],
  ['always', false],
] as const)(
  'a chat block with workers %s watches its own element: %s',
  async (workers, watched) => {
    const h = recording();
    const slot = intelligentUi({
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
      watched ? must(container.querySelector('.tp-answer')) : undefined
    );
  },
  30000
);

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
    interactive: () => true,
    parts: createMessageParts,
  });
  const [row] = projector.project({
    messages: [message],
    toolCalls: [],
  } as unknown as Parameters<typeof projector.project>[0]);
  const parts = row.presentation.parts.filter(
    (part): part is ContentPart => part.type === 'interactive'
  );
  expect(parts).toHaveLength(2);
  const h = runtime((program) => ({
    revision: program.revision,
    nodes: [{ type: 'button', label: 'Go', disabled: false }],
  }));
  const slot = intelligentUi({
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
    createElement(IntelligentAnswer, { part: block('complete'), options })
  );
  await screen.findByRole('slider', { name: 'Count' }, slow);
  expect(h.answers).toHaveLength(1);
  // A new snapshot of the same block keeps the guest.
  rerender(
    createElement(IntelligentAnswer, { part: block('complete'), options })
  );
  await new Promise((done) => setTimeout(done, 20));
  expect(h.answers).toHaveLength(1);

  // Message B, block 0:0. Different text and no row: a new guest, B's controls.
  rerender(
    createElement(IntelligentAnswer, {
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
    createElement(IntelligentAnswer, {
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
    createElement(IntelligentAnswer, {
      part: block('streaming', 0, other.slice(0, 120)),
      rowId: 'm4',
      options,
    })
  );
  rerender(
    createElement(IntelligentAnswer, {
      part: block('complete', 0, body),
      rowId: 'm5',
      options,
    })
  );
  await screen.findByRole('slider', { name: 'Count' }, slow);
  expect(statuses()).toEqual([]);
  expect(request).not.toHaveBeenCalled();
}, 30000);

test('usePartAnswer and the chat registration key a block by its row', async () => {
  const h = runtime(named);
  const options = { loadRuntime: h.loadRuntime };
  function Custom({ part, rowId }: { part: InteractivePart; rowId: string }) {
    const { frame, input } = usePartAnswer(part, { ...options, rowId });
    return createElement(AnswerView, { frame, input });
  }
  const first = block('complete');
  const view = render(createElement(Custom, { part: first, rowId: 'a' }));
  await screen.findByRole('slider', { name: 'Count' }, slow);
  view.rerender(createElement(Custom, { part: first, rowId: 'b' }));
  await waitFor(() => expect(h.answers).toHaveLength(2), slow);
  expect(h.answers[0].dispose).toHaveBeenCalled();
  view.unmount();

  const slot = intelligentUi({ accepts: () => true, options });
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
  expect(entry.answerStyles).toBe(styles.answerStyles);
  expect(entry.installAnswerStyles).toBe(styles.installAnswerStyles);
  expect(entry.answerStyles).toContain('.tp-answer__skeleton');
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
    const slot = intelligentUi({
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
    expect(container.querySelectorAll('.tp-answer')).toHaveLength(blocks.length);
    if (!blocks.length) expect(h.loadRuntime).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  },
  30000
);

test('a used block is listed with its values until it starts over or leaves, and nothing is sent', async () => {
  const settings = createAnswerSettings();
  const h = runtime();
  const slot = intelligentUi<Message>({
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
  expect(settings.read()).toEqual([]);
  use();
  expect(settings.read().map((b) => b.message)).toEqual(['a2']);
  unmount();
  expect(settings.read()).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});
