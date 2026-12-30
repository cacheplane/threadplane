// @vitest-environment jsdom
import '@angular/compiler';
import { NgComponentOutlet } from '@angular/common';
import {
  Component,
  ErrorHandler,
  Input,
  signal,
  type Type,
} from '@angular/core';
import {
  DeferBlockBehavior,
  DeferBlockState,
  getTestBed,
  TestBed,
} from '@angular/core/testing';
import {
  BrowserTestingModule,
  platformBrowserTesting,
} from '@angular/platform-browser/testing';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { Message } from '@threadplane/core';
import type { ControlSource } from '../settings';
import {
  createAnswerUiSettings,
  AnswerUiViewComponent,
  AnswerUiBlockComponent,
  injectAnswerUiPart,
  answerUi,
  type AnswerUiComponents,
  type AnswerUiPart,
  type RangeControl,
} from '../angular';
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
beforeAll(() =>
  getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting())
);
afterAll(() => getTestBed().resetTestEnvironment());
beforeEach(() => {
  request.mockReset();
  vi.stubGlobal('fetch', request);
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
});
function mount<T>(type: Type<T>, inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(type);
  const set = (next: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(next))
      fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };
  set(inputs);
  const el: HTMLElement = fixture.nativeElement;
  return { fixture, el, set };
}
const statuses = (el: HTMLElement) =>
  [...el.querySelectorAll('.tp-answer-ui > [role=status]')].map((node) =>
    node.textContent?.trim()
  );
const rangeOf = (el: HTMLElement, name: string) =>
  el.querySelector<HTMLInputElement>(
    'input[type=range][aria-label="' + name + '"]'
  );

test('tp-answer-ui-view renders a frame, sends input and fills a range with the typed override', () => {
  const seen: RangeControl[] = [];
  @Component({
    selector: 'app-stepper',
    standalone: true,
    template: `<button type="button" [attr.aria-label]="control.label" (click)="control.change(control.value + control.step)">{{ control.value }}</button>`,
  })
  class Stepper {
    private current!: RangeControl;
    @Input() set control(value: RangeControl) {
      seen.push(value);
      this.current = value;
    }
    get control() {
      return this.current;
    }
  }
  const components: AnswerUiComponents = { range: Stepper };
  const input = vi.fn();
  const { el, set } = mount(AnswerUiViewComponent, { frame: slider(30), input });
  expect(el.classList.contains('tp-answer-ui-view')).toBe(true);
  expect(rangeOf(el, 'Copies')?.value).toBe('30');
  expect(document.head.querySelector('style[data-tp-answer-ui]')).toBeTruthy();

  set({ components });
  expect(rangeOf(el, 'Copies')).toBeNull();
  const stepper = must(el.querySelector<HTMLButtonElement>('app-stepper button, button'));
  expect(stepper.getAttribute('aria-label')).toBe('Copies');
  expect(stepper.textContent).toBe('30');
  stepper.click();
  expect(input).toHaveBeenLastCalledWith(0, 31);
  set({ frame: slider(31) });
  expect(el.querySelector('button')?.textContent).toBe('31');
  expect(new Set(seen.map((control) => control.change)).size).toBe(1);

  // Replace the control. The old callback is inert.
  const stale = seen[0].change;
  input.mockClear();
  set({ frame: { revision: 2, nodes: [{ type: 'text', value: 'Done' }] } });
  expect(el.querySelector('button')).toBeNull();
  stale(50);
  expect(input).not.toHaveBeenCalled();
});

test('tp-answer-ui-block shows a skeleton, then the frame, then a failure with a local Retry', async () => {
  const h = runtime();
  const { el, fixture } = mount(AnswerUiBlockComponent, {
    source: programs,
    options: { loadRuntime: h.loadRuntime },
    labels: { retry: 'Try again' },
  });
  expect(el.classList.contains('tp-answer-ui')).toBe(true);
  expect(el.getAttribute('aria-busy')).toBe('true');
  // Words, for a person who sees no motion as well as for a screen reader.
  expect(statuses(el)).toEqual(['Loading interactive block']);
  expect(rangeOf(el, 'Copies')).toBeNull();

  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(rangeOf(el, 'Copies')?.value).toBe('30');
    expect(el.getAttribute('aria-busy')).toBe('false');
  });
  expect(statuses(el)).toEqual([]);
  const copies = must(rangeOf(el, 'Copies'));
  copies.value = '31';
  copies.dispatchEvent(new Event('input', { bubbles: true }));
  expect(h.answers[0].input).toHaveBeenLastCalledWith(0, 31);

  // A terminal failure removes the controls and never repairs on its own.
  h.answers[0].fail({ code: 'guest-failed', revision: 1 });
  fixture.detectChanges();
  expect(statuses(el)).toEqual(['This interactive block is unavailable.']);
  expect(rangeOf(el, 'Copies')).toBeNull();
  await new Promise((done) => setTimeout(done, 20));
  expect(h.answers).toHaveLength(1);

  const retry = must(el.querySelector<HTMLButtonElement>('button.tp-answer-ui__retry'));
  expect(retry.textContent).toBe('Try again');
  retry.click();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(rangeOf(el, 'Copies')).toBeTruthy();
  });
  expect(h.answers).toHaveLength(2);
  expect(statuses(el)).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});

const unloaded =
  'Part of this page did not load. Reload the page to use this interactive block.';
test('a block whose runtime failed to load asks for a new page and offers no Retry', async () => {
  const onReload = vi.fn();
  const loadRuntime = vi.fn(() => Promise.reject(TypeError('Failed to fetch')));
  const { el, fixture } = mount(AnswerUiBlockComponent, {
    source: programs,
    options: { loadRuntime, onReload },
    labels: { reload: 'Load again' },
  });
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(statuses(el)).toEqual([unloaded]);
  });
  const buttons = el.querySelectorAll('button');
  expect([...buttons].map((node) => node.textContent)).toEqual(['Load again']);
  expect(el.getAttribute('aria-busy')).toBe('false');
  buttons[0].click();
  expect(onReload).toHaveBeenCalledOnce();
  expect(loadRuntime).toHaveBeenCalledOnce();
});

test('a chat block whose renderer failed to load asks for a new page', async () => {
  TestBed.configureTestingModule({
    deferBlockBehavior: DeferBlockBehavior.Manual,
  });
  const onReload = vi.fn();
  const slot = answerUi({
    accepts: () => true,
    options: { loadRuntime: runtime().loadRuntime, onReload },
  });
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const { el, fixture } = mount(slot.component, {
    part: block('complete'),
    message: { id: 'a' },
    options: slot.options,
    labels: { incomplete: 'i', unavailable: 'u', retry: 'r' },
  });
  const [deferred] = await fixture.getDeferBlocks();
  await deferred.render(DeferBlockState.Error);
  expect(said).toHaveBeenCalledOnce();
  expect(said.mock.calls[0][0]).toContain('the renderer did not load');
  said.mockRestore();
  expect(statuses(el)).toEqual([unloaded]);
  const button = must(el.querySelector('button'));
  expect(button.textContent).toBe('Reload page');
  button.click();
  expect(onReload).toHaveBeenCalledOnce();
});

test('a block that does not compile has no Retry, and its corrected version replaces it', async () => {
  const said = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const h = runtime();
  const part = (epoch: number, source: string) => ({
    ...block('complete', 0, source),
    key: '0:' + epoch,
    epoch,
  });
  const { el, fixture } = mount(AnswerUiBlockComponent, {
    part: part(0, body.replace('n * 3', 'n * three')),
    rowId: 'a',
    options: { loadRuntime: h.loadRuntime },
  });
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(statuses(el)).toEqual(['This interactive block is unavailable.']);
  }, slow);
  expect(el.querySelector('button')).toBeNull();
  expect(said).toHaveBeenCalledOnce();
  fixture.componentRef.setInput('part', part(1, body));
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(rangeOf(el, 'Copies')).toBeTruthy();
  }, slow);
  expect(statuses(el)).toEqual([]);
  said.mockRestore();
});

test('a frame drawn after a move that it does not answer leaves the shape in the hand', async () => {
  const h = runtime(({ revision }) => ballFrame(20, revision));
  const { el, fixture } = mount(AnswerUiBlockComponent, {
    source: programs,
    options: { loadRuntime: h.loadRuntime },
  });
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(el.querySelector('circle')).toBeTruthy();
  });
  const place = dragBeforeDrawing(el, () => h.answers[0].show(ballFrame(160)));
  fixture.detectChanges();
  expect(h.answers[0].input).toHaveBeenCalledOnce();
  expect(place()).toBe(20);
  h.answers[0].show(ballFrame(40));
  fixture.detectChanges();
  expect(place()).toBe(40);
});

test('a part is provisional until it completes, and two parts are independent', async () => {
  const h = runtime((program) => ({
    revision: program.revision,
    nodes: [{ type: 'slider', label: 'Count', value: 2, min: 0, max: 10 }],
  }));
  const options = { loadRuntime: h.loadRuntime };
  const settings = createAnswerUiSettings();
  const rendered = () => settings.rendered?.({ messages: [{ id: 'a', role: 'assistant' }] });
  const first = mount(AnswerUiBlockComponent, {
    part: block('closed', 0),
    rowId: 'a',
    settings,
    options,
  });
  const second = mount(AnswerUiBlockComponent, {
    part: block('complete', 1),
    options,
  });
  await vi.waitFor(() => {
    first.fixture.detectChanges();
    second.fixture.detectChanges();
    expect(rangeOf(first.el, 'Count') && rangeOf(second.el, 'Count')).toBeTruthy();
    expect(second.el.getAttribute('aria-busy')).toBe('false');
  }, slow);
  // Closed, with the run still going: live, and announced as not final.
  expect(first.el.getAttribute('aria-busy')).toBe('true');
  expect(first.el.getAttribute('data-phase')).toBe('closed');
  expect(rendered()).toBeUndefined();
  expect(h.answers).toHaveLength(2);
  first.set({ part: block('complete', 0) });
  await vi.waitFor(() => {
    first.fixture.detectChanges();
    expect(first.el.getAttribute('aria-busy')).toBe('false');
    expect(rendered()?.controls).toEqual(['number']);
  }, slow);
  expect(h.answers).toHaveLength(2);

  const two = must(rangeOf(second.el, 'Count'));
  two.value = '7';
  two.dispatchEvent(new Event('input', { bubbles: true }));
  expect(h.answers[1].input).toHaveBeenCalledWith(0, 7);
  expect(h.answers[0].input).not.toHaveBeenCalled();
  // A block that ends unfinished is a labelled fallback. Its neighbor works.
  second.set({ part: block('incomplete', 1) });
  expect(statuses(second.el)).toEqual(['This interactive block did not finish.']);
  expect(second.el.querySelector('input,button')).toBeNull();
  const one = must(rangeOf(first.el, 'Count'));
  one.value = '3';
  one.dispatchEvent(new Event('input', { bubbles: true }));
  expect(h.answers[0].input).toHaveBeenCalledWith(0, 3);
  expect(h.answers[0].dispose).not.toHaveBeenCalled();
  h.answers[0].fail({ code: 'guest-failed', revision: 1 });
  first.fixture.detectChanges();
  expect(rendered()).toBeUndefined();
  expect(settings.read()).toEqual([]);
  expect(request).not.toHaveBeenCalled();
}, 30000);

// What stock Angular chat takes. The chat depends on this package, so nothing
// here imports it, and its own type tests hold the renderer to the real type.
interface ChatRenderer {
  readonly component: Type<unknown>;
  readonly accepts?: (message: Message) => boolean;
  readonly options?: unknown;
  readonly labels?: {
    readonly incomplete?: string;
    readonly unavailable?: string;
    readonly retry?: string;
    readonly waiting?: string;
    readonly run?: string;
  };
}

test('answerUi needs no options, and then leaves the decision to chat', () => {
  for (const slot of [answerUi(), answerUi({}), answerUi({ accepts: undefined })])
    // No key at all: chat reads its presence.
    expect(Object.keys(slot).sort()).toEqual(['component', 'options', 'withControls']);
  const chat: ChatRenderer = answerUi();
  expect(chat.accepts).toBeUndefined();
  const labelled: ChatRenderer = answerUi({
    labels: { waiting: 'From before', run: 'Start', loading: 'Wait' },
  });
  // Chat shows these two before it creates a renderer.
  expect(labelled.labels).toEqual({ waiting: 'From before', run: 'Start' });
});

test('answerUi returns the chat slot and defers the renderer', async () => {
  const h = runtime();
  const accepts = vi.fn((message: { readonly id: string }) => message.id === 'a');
  const slot = answerUi({
    accepts,
    labels: { retry: 'Again', incomplete: undefined, wentBack: 'Back' },
    options: { loadRuntime: h.loadRuntime },
  });
  expect(Object.keys(slot).sort()).toEqual([
    'accepts',
    'component',
    'labels',
    'options',
    'withControls',
  ]);
  // Chat itself shows these: it creates no renderer for an unfinished block.
  expect(slot.labels).toEqual({ retry: 'Again' });
  expect(Object.keys(answerUi({ accepts })).sort()).toEqual([
    'accepts',
    'component',
    'options',
    'withControls',
  ]);
  expect(slot.accepts).toBe(accepts);
  // Exactly what stock Angular chat takes.
  const chat: ChatRenderer = slot;
  const direct: ChatRenderer = answerUi({
    accepts: (message) => message.id === 'a',
  });
  expect(direct.component).toBe(chat.component);
  expect(h.loadRuntime).not.toHaveBeenCalled();

  // The four inputs the chat sets, as the chat sets them.
  const { el, fixture } = mount(slot.component, {
    part: block('complete'),
    message: { id: 'a' },
    options: slot.options,
    labels: { incomplete: 'Unfinished', unavailable: 'Broken', retry: 'Retry' },
  });
  // Deferred: a placeholder first, then the block.
  expect(el.querySelector('tp-answer-ui-block')).toBeNull();
  // The style sheet comes with the renderer, so the placeholder reads and
  // keeps its room without one, and only the block that follows announces it.
  const waiting = must(el.querySelector<HTMLElement>('[aria-busy="true"]'));
  expect(waiting.textContent?.trim()).toBe('Loading interactive block');
  expect(waiting.style.minHeight).toBe('96px');
  expect(statuses(el)).toEqual([]);
  await vi.waitFor(
    () => {
      fixture.detectChanges();
      expect(rangeOf(el, 'Copies')).toBeTruthy();
    },
    { timeout: 5000 }
  );
  h.answers[0].fail({ code: 'guest-failed', revision: 1 });
  fixture.detectChanges();
  expect(statuses(el)).toEqual(['Broken']);
  expect(el.querySelector('button.tp-answer-ui__retry')?.textContent).toBe('Again');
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
  // A block that did not finish has nothing to run: the engine is not asked for.
  const unfinished = mount(slot.component, {
    part: block('incomplete'),
    message: { id: 'a' },
    options: slot.options,
    labels,
  });
  await vi.waitFor(() => {
    unfinished.fixture.detectChanges();
    expect(statuses(unfinished.el)).toEqual(['i']);
  });
  expect(h.prepareAnswerUi).not.toHaveBeenCalled();
  unfinished.fixture.destroy();
  h.loadRuntime.mockClear();

  // The fence has only opened. Setting the inputs is all that has happened:
  // a block's own start is asynchronous, so this is the registration.
  const first = mount(slot.component, {
    part: block('streaming', 0, ''),
    message: { id: 'a' },
    options: slot.options,
    labels,
  });
  expect(h.loadRuntime).toHaveBeenCalledOnce();
  expect(h.created).toHaveLength(0);
  await vi.waitFor(() =>
    expect(h.prepareAnswerUi).toHaveBeenCalledWith({ compact: false })
  );
  // Once for a registration, however many blocks follow.
  mount(slot.component, {
    part: block('streaming', 1, ''),
    message: { id: 'a' },
    options: slot.options,
    labels,
  });
  expect(h.prepareAnswerUi).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();
  first.fixture.destroy();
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
    const { el, fixture } = mount(slot.component, {
      part: block('complete'),
      message: { id: 'a' },
      options: slot.options,
      labels: { incomplete: 'i', unavailable: 'u', retry: 'r' },
    });
    await vi.waitFor(
      () => {
        fixture.detectChanges();
        expect(rangeOf(el, 'Copies')).toBeTruthy();
      },
      { timeout: 10000 }
    );
    expect(h.created).toHaveLength(1);
    expect(h.created[0].target).toBe(
      watched ? must(el.querySelector('tp-answer-ui-block')) : undefined
    );
  },
  30000
);

test('one mounted block handed a block of another message under the same key starts that block', async () => {
  const h = runtime(named);
  const options = { loadRuntime: h.loadRuntime };
  const { el, fixture, set } = mount(AnswerUiBlockComponent, {
    part: block('complete'),
    options,
  });
  const shows = (name: string) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      expect(rangeOf(el, name)).toBeTruthy();
    }, slow);
  await shows('Count');
  expect(h.answers).toHaveLength(1);
  // A new snapshot of the same block keeps the guest.
  set({ part: block('complete') });
  await new Promise((done) => setTimeout(done, 20));
  expect(h.answers).toHaveLength(1);

  // Message B, block 0:0. Different text and no row: a new guest, B's controls.
  set({ part: block('complete', 0, other) });
  await shows('Total');
  expect(rangeOf(el, 'Count')).toBeNull();
  expect(h.answers).toHaveLength(2);
  expect(h.answers[0].dispose).toHaveBeenCalled();
  expect(statuses(el)).toEqual([]);

  // Equal text in another row is still another block.
  set({ part: block('complete', 0, other), rowId: 'm3' });
  await vi.waitFor(() => expect(h.answers).toHaveLength(3), slow);
  expect(h.answers[1].dispose).toHaveBeenCalled();
  await shows('Total');

  // A streaming block replaced by another message's block does not fail.
  set({ part: block('streaming', 0, other.slice(0, 120)), rowId: 'm4' });
  set({ part: block('complete', 0, body), rowId: 'm5' });
  await shows('Count');
  expect(statuses(el)).toEqual([]);
  expect(request).not.toHaveBeenCalled();
}, 30000);

test('focus stays in a block that a correction replaces, and nowhere else is it taken from', async () => {
  const h = runtime();
  const slot = answerUi({
    accepts: () => true,
    options: { loadRuntime: h.loadRuntime },
  });
  // As the chat does: one renderer for each part key.
  @Component({
    selector: 'app-row',
    standalone: true,
    imports: [NgComponentOutlet],
    template: `<textarea></textarea>
      @for (part of parts(); track part.key) {
        <ng-container *ngComponentOutlet="renderer; inputs: { part, message, options, labels }" />
      }`,
  })
  class Row {
    readonly parts = signal<AnswerUiPart[]>([]);
    readonly renderer = slot.component;
    readonly options = slot.options;
    readonly message = { id: 'a' };
    readonly labels = { incomplete: 'i', unavailable: 'u', retry: 'Retry' };
  }
  const { fixture, el } = mount(Row, {});
  document.body.append(el);
  const show = (epoch: number, source: string) => {
    fixture.componentInstance.parts.set([
      { ...block('closed', 1, source), key: '1:' + epoch, epoch },
    ]);
    fixture.detectChanges();
  };
  const find = (selector: string) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      return must(el.querySelector<HTMLElement>(selector));
    }, slow);
  const answer = () => el.querySelector('tp-answer-ui-block');
  // Its worker is lost, which another attempt can mend.
  const lose = async () => {
    await find('input[type=range]');
    must(h.answers.at(-1)).fail({ code: 'worker-failed', revision: 1 });
  };

  show(0, body);
  await lose();
  (await find('.tp-answer-ui__retry')).focus();
  show(1, body);
  await find('input[type=range]');
  expect(document.activeElement).toBe(answer());
  // The block is a place to start from, not another tab stop.
  (await find('input[type=range]')).focus();
  expect(answer()?.hasAttribute('tabindex')).toBe(false);

  // Pressing Retry takes the button away and leaves the focus in the block.
  show(2, body);
  await lose();
  const button = await find('.tp-answer-ui__retry');
  button.focus();
  button.click();
  fixture.detectChanges();
  expect(document.activeElement).toBe(answer());
  show(3, body);
  await find('input[type=range]');
  expect(document.activeElement).toBe(answer());

  // Someone who has moved on is left alone.
  show(4, body);
  (await find('input[type=range]')).focus();
  const message = await find('textarea');
  message.focus();
  show(5, body);
  await find('input[type=range]');
  expect(document.activeElement).toBe(message);
  // Also when they moved on after the old block went and before the new came.
  (await find('input[type=range]')).focus();
  fixture.componentInstance.parts.set([]);
  fixture.detectChanges();
  message.focus();
  show(6, body);
  await find('input[type=range]');
  expect(document.activeElement).toBe(message);
  el.remove();
}, 60000);

test('injectAnswerUiPart and the chat registration key a block by its row', async () => {
  const h = runtime(named);
  const options = { loadRuntime: h.loadRuntime };
  @Component({
    selector: 'app-custom',
    standalone: true,
    imports: [AnswerUiViewComponent],
    template: `<tp-answer-ui-view [frame]="answer.frame()" [input]="answer.input" />`,
  })
  class Custom {
    readonly part = signal(block('complete'));
    readonly row = signal('a');
    readonly answer = injectAnswerUiPart(this.part, {
      ...options,
      rowId: this.row,
    });
  }
  const custom = TestBed.createComponent(Custom);
  custom.detectChanges();
  await vi.waitFor(() => {
    custom.detectChanges();
    expect(rangeOf(custom.nativeElement, 'Count')).toBeTruthy();
  }, slow);
  custom.componentInstance.row.set('b');
  custom.detectChanges();
  await vi.waitFor(() => expect(h.answers).toHaveLength(2), slow);
  expect(h.answers[0].dispose).toHaveBeenCalled();
  custom.destroy();

  const slot = answerUi({ accepts: () => true, options });
  const part = block('complete');
  const { el, fixture, set } = mount(slot.component, {
    part,
    message: { id: 'a' },
    options: slot.options,
  });
  await vi.waitFor(
    () => {
      fixture.detectChanges();
      expect(rangeOf(el, 'Count')).toBeTruthy();
    },
    slow
  );
  expect(h.answers).toHaveLength(3);
  set({ message: { id: 'b' } });
  await vi.waitFor(() => expect(h.answers).toHaveLength(4), slow);
  expect(h.answers[2].dispose).toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
}, 30000);

function broken(where: 'constructor' | 'template') {
  @Component({
    selector: 'app-broken-range',
    standalone: true,
    template: `{{ read() }}`,
  })
  class Broken {
    @Input() control!: RangeControl;
    constructor() {
      if (where === 'constructor') throw Error('Broken range constructor');
    }
    read(): string {
      throw Error('Broken range template');
    }
  }
  return Broken;
}
test.each(['constructor', 'template'] as const)(
  'a range override that throws in its %s is contained and shown as unavailable',
  async (where) => {
    const handleError = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: ErrorHandler, useValue: { handleError } }],
    });
    const h = runtime();
    const slot = answerUi({
      accepts: () => true,
      components: { range: broken(where) },
      options: { loadRuntime: h.loadRuntime },
    });
    const { el, fixture } = mount(slot.component, {
      part: block('complete'),
      message: { id: 'a' },
      options: slot.options,
      labels: { incomplete: 'Unfinished', unavailable: 'Broken', retry: 'Again' },
    });
    await vi.waitFor(
      () => {
        fixture.detectChanges();
        expect(statuses(el)).toEqual(['Broken']);
      },
      slow
    );
    // Nothing of the failed renderer stays, and the application is told once.
    expect(el.querySelector('tp-answer-ui-view, app-broken-range, input')).toBeNull();
    expect(handleError).toHaveBeenCalledTimes(1);
    expect(String(handleError.mock.calls[0][0])).toContain('Broken range ' + where);
    // Later change detection does not throw or report again.
    fixture.detectChanges();
    await new Promise((done) => setTimeout(done, 20));
    fixture.detectChanges();
    expect(handleError).toHaveBeenCalledTimes(1);
    expect(h.answers).toHaveLength(1);

    // Retry runs locally and fails the same way. It does not loop.
    must(el.querySelector<HTMLButtonElement>('button.tp-answer-ui__retry')).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(handleError).toHaveBeenCalledTimes(2);
      expect(statuses(el)).toEqual(['Broken']);
    }, slow);
    expect(request).not.toHaveBeenCalled();
  },
  30000
);

test('tp-answer-ui-view reports a range override that throws and renders nothing', () => {
  const failures: unknown[] = [];
  const { el, fixture, set } = mount(AnswerUiViewComponent, {
    frame: slider(30),
    input: vi.fn(),
  });
  fixture.componentInstance.renderError.subscribe((error) => failures.push(error));
  set({ components: { range: broken('constructor') } });
  expect(failures).toHaveLength(1);
  expect(el.childElementCount).toBe(0);
  // The same override is not tried again for every frame.
  set({ frame: slider(31) });
  expect(failures).toHaveLength(1);
  // Removing it renders the frame.
  set({ components: undefined });
  expect(rangeOf(el, 'Copies')?.value).toBe('31');
});

test('the style sheet and its installer are exported for a strict style policy', async () => {
  const entry = await import('../angular');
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
    const mounted = blocks.map((part) =>
      mount(slot.component, { part, message, options: slot.options, labels })
    );
    const all = (selector: string) =>
      mounted.flatMap(({ el }) => [...el.querySelectorAll(selector)]);
    const live = blocks.filter((part) => part.phase === 'complete').length;
    const unfinished = blocks.filter((part) => part.phase === 'incomplete');
    await vi.waitFor(() => {
      for (const { fixture } of mounted) fixture.detectChanges();
      expect(
        all('.tp-answer-ui-view button').map((button) => button.textContent)
      ).toEqual(Array.from({ length: live }, () => 'Go'));
      expect(mounted.flatMap(({ el }) => statuses(el))).toEqual(
        unfinished.map(() => 'Unfinished')
      );
    }, slow);
    await new Promise((done) => setTimeout(done, 20));
    for (const { fixture } of mounted) fixture.detectChanges();
    // A guest runs for a finished block and for nothing else.
    expect(h.answers.filter((answer) => answer.installed.length)).toHaveLength(live);
    expect(all('button')).toHaveLength(live);
    expect(all('.tp-answer-ui')).toHaveLength(blocks.length);
    if (!blocks.length) expect(h.loadRuntime).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  },
  30000
);

test('a deferred Chat renderer registers only for its mounted session and releases on destroy', async () => {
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
  const { el, fixture } = mount(slot.component, { part, message, options: slot.withControls?.(hook) });
  const range = await vi.waitFor(() => {
    fixture.detectChanges();
    expect(mounted.size).toBe(1);
    return must(rangeOf(el, 'Copies'));
  }, slow);
  range.value = '40';
  range.dispatchEvent(new Event('input', { bubbles: true }));
  must(h.answers.at(-1)).show({ ...slider(40), revision: 2 });
  const [source] = mounted;
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(source.capture(turn)?.settings).toEqual([
      { message: 'a', block: 0, controls: [{ label: 'Copies', value: 40, saidSince: 0 }] },
    ]);
  }, slow);
  fixture.destroy();
  expect(mounted.size).toBe(0);
  expect(source.capture(turn)).toBeUndefined();
  expect(request).not.toHaveBeenCalled();
}, 30000);

test('a used block is listed with its values until it starts over or leaves, and nothing is sent', async () => {
  const settings = createAnswerUiSettings();
  const h = runtime();
  const { el, set, fixture } = mount(AnswerUiBlockComponent, {
    part: block('complete'),
    rowId: 'a1',
    settings,
    options: { loadRuntime: h.loadRuntime },
  });
  const shown = () =>
    vi.waitFor(() => {
      fixture.detectChanges();
      return must(rangeOf(el, 'Copies'));
    }, slow);
  const use = (range: HTMLInputElement) => {
    range.value = '40';
    range.dispatchEvent(new Event('input'));
  };
  const range = await shown();
  const rendered = (id: string) => settings.rendered?.({ messages: [{ id, role: 'assistant' }] });
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(rendered('a1')?.controls).toEqual(['number']);
  }, slow);
  expect(settings.read()).toEqual([]);
  use(range);
  expect(settings.read()).toEqual([
    { message: 'a1', block: 0, controls: [{ label: 'Copies', value: 30 }], shows: [] },
  ]);
  // The same key in another message is another block.
  set({ rowId: 'a2' });
  const next = await shown();
  expect(rendered('a1')).toBeUndefined();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(rendered('a2')?.controls).toEqual(['number']);
  }, slow);
  expect(settings.read()).toEqual([]);
  use(next);
  expect(settings.read().map((b) => b.message)).toEqual(['a2']);
  fixture.destroy();
  expect(settings.read()).toEqual([]);
  expect(rendered('a2')).toBeUndefined();
  expect(request).not.toHaveBeenCalled();
});

test('a control the person moved says how many messages came after', async () => {
  const settings = createAnswerUiSettings();
  const h = recording();
  const { el, fixture } = mount(AnswerUiBlockComponent, {
    part: block('complete'),
    rowId: 'a1',
    settings,
    options: { loadRuntime: h.loadRuntime },
  });
  const range = await vi.waitFor(() => {
    fixture.detectChanges();
    return must(rangeOf(el, 'Copies'));
  }, slow);
  range.value = '40';
  range.dispatchEvent(new Event('input', { bubbles: true }));
  must(h.created.at(-1)).onFrame({ ...slider(40), revision: 2 });
  fixture.detectChanges();
  const turn = { messages: [{ role: 'assistant', id: 'a1' }] };
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(settings.rendered?.(turn)?.changed).toBe(true);
  }, slow);
  const said = (id: string) => ({ id, role: 'user' });
  const controls = (...messages: ReturnType<typeof said>[]) =>
    settings.read({ messages }).flatMap((block) => block.controls);
  expect(controls(said('u1'))).toEqual([{ label: 'Copies', value: 40, saidSince: 0 }]);
  expect(controls(said('u1'), said('u2'))).toEqual([{ label: 'Copies', value: 40, saidSince: 1 }]);
  expect(request).not.toHaveBeenCalled();
});

test('a block says beside the control that a change was undone, in chat and alone, unless told not to', async () => {
  const labels = { wentBack: 'Zurück auf {value}.' };
  for (const notices of [undefined, false])
    for (const chat of [false, true]) {
      const h = recording();
      const options = { loadRuntime: h.loadRuntime };
      const slot = answerUi({ accepts: () => true, labels, notices, options });
      const { el, fixture } = chat
        ? mount(slot.component, {
            part: block('complete'),
            message: { id: 'a' },
            options: slot.options,
          })
        : mount(AnswerUiBlockComponent, { source: programs, labels, notices, options });
      const range = await vi.waitFor(() => {
        fixture.detectChanges();
        return must(rangeOf(el, 'Copies'));
      }, slow);
      range.value = '9';
      range.dispatchEvent(new Event('input'));
      const answer = must(h.created.at(-1));
      answer.onFrame({ ...slider(2), revision: 2 });
      answer.onInputRejected?.({ code: 'constraint', index: 0, revision: 2 });
      fixture.detectChanges();
      expect(el.querySelector('.tp-answer-ui__notice')?.textContent).toBe(
        notices === false ? undefined : 'Zurück auf 2.'
      );
      fixture.destroy();
    }
  expect(request).not.toHaveBeenCalled();
});
