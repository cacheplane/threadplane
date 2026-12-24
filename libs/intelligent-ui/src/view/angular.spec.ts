// @vitest-environment jsdom
import '@angular/compiler';
import {
  Component,
  ErrorHandler,
  Input,
  signal,
  type Type,
} from '@angular/core';
import { getTestBed, TestBed } from '@angular/core/testing';
import {
  BrowserTestingModule,
  platformBrowserTesting,
} from '@angular/platform-browser/testing';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { ChatIntelligentUiRenderer } from '@threadplane/angular/chat';
import {
  createAnswerSettings,
  AnswerViewComponent,
  IntelligentAnswerComponent,
  injectPartAnswer,
  intelligentUiRenderer,
  type AnswerComponents,
  type InteractivePart,
  type RangeControl,
} from '../angular';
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
  [...el.querySelectorAll('.tp-answer__status[role=status]')].map((node) =>
    node.textContent?.trim()
  );
const rangeOf = (el: HTMLElement, name: string) =>
  el.querySelector<HTMLInputElement>(
    'input[type=range][aria-label="' + name + '"]'
  );

test('tp-answer-view renders a frame, sends input and fills a range with the typed override', () => {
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
  const components: AnswerComponents = { range: Stepper };
  const input = vi.fn();
  const { el, set } = mount(AnswerViewComponent, { frame: slider(30), input });
  expect(el.classList.contains('tp-answer-view')).toBe(true);
  expect(rangeOf(el, 'Copies')?.value).toBe('30');
  expect(document.head.querySelector('style[data-tp-answer]')).toBeTruthy();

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

test('tp-intelligent-answer shows a skeleton, then the frame, then a failure with a local Retry', async () => {
  const h = runtime();
  const { el, fixture } = mount(IntelligentAnswerComponent, {
    source: programs,
    options: { loadRuntime: h.loadRuntime },
    labels: { retry: 'Try again' },
  });
  expect(el.classList.contains('tp-answer')).toBe(true);
  expect(el.getAttribute('aria-busy')).toBe('true');
  expect(
    el.querySelector('[role=status][aria-label="Loading interactive block"]')
  ).toBeTruthy();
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

  const retry = must(el.querySelector<HTMLButtonElement>('button.tp-answer__retry'));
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

test('a part is provisional until it completes, and two parts are independent', async () => {
  const h = runtime((program) => ({
    revision: program.revision,
    nodes: [{ type: 'slider', label: 'Count', value: 2, min: 0, max: 10 }],
  }));
  const options = { loadRuntime: h.loadRuntime };
  const first = mount(IntelligentAnswerComponent, {
    part: block('closed', 0),
    options,
  });
  const second = mount(IntelligentAnswerComponent, {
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
  expect(h.answers).toHaveLength(2);
  first.set({ part: block('complete', 0) });
  await vi.waitFor(() => {
    first.fixture.detectChanges();
    expect(first.el.getAttribute('aria-busy')).toBe('false');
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
  expect(request).not.toHaveBeenCalled();
}, 30000);

test('intelligentUiRenderer returns the chat slot and defers the renderer', async () => {
  const h = runtime();
  const accepts = vi.fn((message: { readonly id: string }) => message.id === 'a');
  const slot = intelligentUiRenderer({
    accepts,
    labels: { retry: 'Again' },
    options: { loadRuntime: h.loadRuntime },
  });
  expect(Object.keys(slot).sort()).toEqual(['accepts', 'component', 'options']);
  expect(slot.accepts).toBe(accepts);
  // Exactly what stock Angular chat takes.
  const chat: ChatIntelligentUiRenderer = slot;
  const direct: ChatIntelligentUiRenderer = intelligentUiRenderer({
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
  expect(el.querySelector('tp-intelligent-answer')).toBeNull();
  expect(el.querySelector('[aria-busy="true"] [role=status]')).toBeTruthy();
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
  expect(el.querySelector('button.tp-answer__retry')?.textContent).toBe('Again');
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
  const slot = intelligentUiRenderer({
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
  expect(h.prepareAnswers).not.toHaveBeenCalled();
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
    expect(h.prepareAnswers).toHaveBeenCalledWith({ compact: false })
  );
  // Once for a registration, however many blocks follow.
  mount(slot.component, {
    part: block('streaming', 1, ''),
    message: { id: 'a' },
    options: slot.options,
    labels,
  });
  expect(h.prepareAnswers).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();
  first.fixture.destroy();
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
    const slot = intelligentUiRenderer({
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
      watched ? must(el.querySelector('tp-intelligent-answer')) : undefined
    );
  },
  30000
);

test('one mounted block handed a block of another message under the same key starts that block', async () => {
  const h = runtime(named);
  const options = { loadRuntime: h.loadRuntime };
  const { el, fixture, set } = mount(IntelligentAnswerComponent, {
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

test('injectPartAnswer and the chat registration key a block by its row', async () => {
  const h = runtime(named);
  const options = { loadRuntime: h.loadRuntime };
  @Component({
    selector: 'app-custom',
    standalone: true,
    imports: [AnswerViewComponent],
    template: `<tp-answer-view [frame]="answer.frame()" [input]="answer.input" />`,
  })
  class Custom {
    readonly part = signal(block('complete'));
    readonly row = signal('a');
    readonly answer = injectPartAnswer(this.part, {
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

  const slot = intelligentUiRenderer({ accepts: () => true, options });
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
    const slot = intelligentUiRenderer({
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
    expect(el.querySelector('tp-answer-view, app-broken-range, input')).toBeNull();
    expect(handleError).toHaveBeenCalledTimes(1);
    expect(String(handleError.mock.calls[0][0])).toContain('Broken range ' + where);
    // Later change detection does not throw or report again.
    fixture.detectChanges();
    await new Promise((done) => setTimeout(done, 20));
    fixture.detectChanges();
    expect(handleError).toHaveBeenCalledTimes(1);
    expect(h.answers).toHaveLength(1);

    // Retry runs locally and fails the same way. It does not loop.
    must(el.querySelector<HTMLButtonElement>('button.tp-answer__retry')).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(handleError).toHaveBeenCalledTimes(2);
      expect(statuses(el)).toEqual(['Broken']);
    }, slow);
    expect(request).not.toHaveBeenCalled();
  },
  30000
);

test('tp-answer-view reports a range override that throws and renders nothing', () => {
  const failures: unknown[] = [];
  const { el, fixture, set } = mount(AnswerViewComponent, {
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
    const slot = intelligentUiRenderer({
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
        all('.tp-answer-view button').map((button) => button.textContent)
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
    expect(all('.tp-answer')).toHaveLength(blocks.length);
    if (!blocks.length) expect(h.loadRuntime).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  },
  30000
);

test('a used block is listed with its values until it starts over or leaves, and nothing is sent', async () => {
  const settings = createAnswerSettings();
  const h = runtime();
  const { el, set, fixture } = mount(IntelligentAnswerComponent, {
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
  expect(settings.read()).toEqual([]);
  use(range);
  expect(settings.read()).toEqual([
    { message: 'a1', block: 0, controls: [{ label: 'Copies', value: 30 }], shows: [] },
  ]);
  // The same key in another message is another block.
  set({ rowId: 'a2' });
  const next = await shown();
  expect(settings.read()).toEqual([]);
  use(next);
  expect(settings.read().map((b) => b.message)).toEqual(['a2']);
  fixture.destroy();
  expect(settings.read()).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});
