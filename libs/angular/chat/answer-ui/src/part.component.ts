import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ErrorHandler,
  ViewContainerRef,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  type ComponentRef,
  type Type,
} from '@angular/core';
import type { AnswerUiPart } from '@threadplane/content/messages';
import type { AnswerUiControls, Message } from '@threadplane/core';

/**
 * The fallback strings of `ChatAnswerUiInputs` in
 * `@threadplane/angular/chat`, which documents them.
 */
export interface AnswerUiPartLabels {
  readonly incomplete: string;
  readonly unavailable: string;
  readonly retry: string;
  readonly waiting?: string;
  readonly run?: string;
  readonly loading?: string;
  readonly unloaded?: string;
  readonly reload?: string;
}

/**
 * The members of `ChatAnswerUiRenderer` in `@threadplane/angular/chat`,
 * which documents them. Structural, so this entry point takes a renderer
 * without importing the chat entry point.
 */
export interface AnswerUiRenderer {
  readonly component: Type<unknown>;
  readonly accepts?: (message: Message) => boolean;
  readonly options?: unknown;
  readonly withControls?: (hook: AnswerUiControls) => unknown;
  readonly labels?: Partial<AnswerUiPartLabels>;
}

/**
 * The programs that ran in a session, by themselves or because the reader
 * asked. Chat keeps one for each session, so a chat that is shown again does
 * not ask again, and other code in the same place does. One that is still
 * arriving is held by its place in the conversation. A whole one is its own
 * key: a server may give every message a new id.
 */
export type RanBlocks = Map<string, string>;

/**
 * The built-in renderer, once a block needed it. One for the page. Null when
 * its file did not load: browsers remember that until the page is loaded
 * again, so asking again cannot help.
 */
const builtIn = signal<AnswerUiRenderer | null | undefined>(undefined);
let loading: Promise<void> | undefined;

/** The inputs chat sets on a renderer component. */
interface RendererInputs {
  readonly part: AnswerUiPart;
  readonly message: Message;
  readonly options: unknown;
  readonly labels: AnswerUiPartLabels;
}

/** Its closing fence arrived, so there is no more of it to come. */
const whole = ({ phase }: AnswerUiPart) => phase === 'closed' || phase === 'complete';

let nextId = 0;

/**
 * Hosts the renderer of one interactive block: the application's, or the
 * built-in one, which loads with the first block that runs. The Markdown tree
 * creates one host for each `part.key`, so the renderer instance lives exactly
 * as long as the key.
 *
 * With `asks` the block waits, unless the same program ran in this session:
 * the host shows what it is and a control that runs it, and until that is
 * used no renderer is created or loaded.
 *
 * Angular has no error boundary. This host contains what it can: a failure
 * while the renderer is created, while its inputs are set, or during its
 * first change detection destroys the renderer, reports the error to the
 * `ErrorHandler` and shows the `unavailable` label with a retry control. The
 * renderer is tried again when the reader asks, and once when the block
 * reaches a later phase, since a source that failed while it streamed may
 * render once it is whole. A failure in a later change detection, in an
 * effect or in asynchronous work is the renderer's to handle.
 *
 * @internal
 */
@Component({
  selector: 'chat-answer-ui-part',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The Markdown body it sits in is not encapsulated either.
  encapsulation: ViewEncapsulation.None,
  // The host is styled here and not by a style attribute, which a strict
  // Content Security Policy blocks.
  styles: `
    chat-answer-ui-part { display: contents; }
    .chat-answer-ui__fallback {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px 12px;
      margin: 0 0 0.75rem;
      padding: 8px 12px;
      border: 1px dashed var(--tplane-chat-separator);
      border-radius: var(--tplane-chat-radius-card);
      font-size: var(--tplane-chat-font-size-sm);
      line-height: var(--tplane-chat-line-height-tight);
    }
    .chat-answer-ui__fallback .chat-answer-ui__status {
      margin: 0;
      color: var(--tplane-chat-text-muted);
      font-size: inherit;
      line-height: inherit;
    }
    .chat-answer-ui__retry {
      padding: 0;
      border: 0;
      background: none;
      color: var(--tplane-chat-primary);
      font: inherit;
      text-decoration: underline;
      cursor: pointer;
    }
    .chat-answer-ui__run, .chat-answer-ui__reload { min-width: 44px; min-height: 44px; text-align: start; }
    .chat-answer-ui__start { outline: none; }
    .chat-answer-ui__retry:focus-visible {
      outline: 2px solid var(--tplane-chat-focus-ring);
      outline-offset: 2px;
      border-radius: var(--tplane-chat-radius-sm);
    }
  `,
  template: `
    <!-- After Run or Retry disappears, the block's own controls come next. -->
    <span class="chat-answer-ui__start" tabindex="-1" #start></span>
    @if (part().phase === 'incomplete') {
      <div class="chat-answer-ui__fallback">
        <p class="chat-answer-ui__status" role="status" data-state="incomplete" [attr.data-reason]="part().reason">{{ labels().incomplete }}</p>
      </div>
    } @else if (waits()) {
      <div class="chat-answer-ui__fallback">
        <p class="chat-answer-ui__status" data-state="waiting" [id]="id">{{ labels().waiting ?? 'This interactive block has not run yet.' }}</p>
        <button type="button" class="chat-answer-ui__retry chat-answer-ui__run" [attr.aria-label]="numbered() ? (labels().run ?? 'Run') + ' ' + (part().index + 1) : null" [attr.aria-describedby]="id" (click)="allowed.set(ran())" #run>{{ labels().run ?? 'Run' }}</button>
      </div>
    } @else if (chosen() === null) {
      <div class="chat-answer-ui__fallback">
        <p class="chat-answer-ui__status" role="status" data-state="unloaded">{{ labels().unloaded ?? 'Part of this page did not load. Reload the page to use this interactive block.' }}</p>
        <button type="button" class="chat-answer-ui__retry chat-answer-ui__reload" (click)="reload()">{{ labels().reload ?? 'Reload page' }}</button>
      </div>
    } @else if (!chosen() && !timedOut()) {
      <div class="chat-answer-ui__fallback" aria-busy="true">
        <p class="chat-answer-ui__status" role="status" data-state="loading">{{ labels().loading ?? 'Loading interactive block' }}</p>
      </div>
    } @else if (timedOut() || failed()) {
      <div class="chat-answer-ui__fallback">
        <p class="chat-answer-ui__status" role="status" data-state="unavailable">{{ labels().unavailable }}</p>
        <button type="button" class="chat-answer-ui__retry" (click)="retry()" #retryButton>{{ labels().retry }}</button>
      </div>
    }
  `,
})
export class ChatAnswerUiPartComponent {
  readonly part = input.required<AnswerUiPart>();
  readonly message = input.required<Message>();
  /** Undefined for the built-in renderer. */
  readonly renderer = input<AnswerUiRenderer>();
  /** Loads the built-in renderer. */
  readonly load = input.required<() => Promise<AnswerUiRenderer>>();
  readonly labels = input.required<AnswerUiPartLabels>();
  /** The memory of the session the block is in. */
  readonly ran = input.required<RanBlocks>();
  readonly controls = input<AnswerUiControls>();
  /** The block is not from a reply this page saw arrive: ask before it runs. */
  readonly asks = input(false);
  /** The message has more blocks than this one. */
  readonly numbered = input(false);

  protected readonly failed = signal(false);
  protected readonly timedOut = signal(false);
  // The renderer is inserted as the next sibling of this host element.
  private readonly container = inject(ViewContainerRef);
  private readonly errors = inject(ErrorHandler);
  private ref?: ComponentRef<unknown>;
  private mountedIn?: RanBlocks;
  private component?: Type<unknown>;
  /** The phase the renderer failed in. */
  private failedPhase?: AnswerUiPart['phase'];
  private readonly attempt = signal(0);

  protected readonly id = `chat-answer-ui-${nextId++}`;
  private readonly start = viewChild<ElementRef<HTMLElement>>('start');
  private readonly button = viewChild<ElementRef<HTMLElement>>('run');
  private readonly retryButton = viewChild<ElementRef<HTMLElement>>('retryButton');
  protected readonly chosen = computed(() => this.renderer() ?? builtIn());
  private readonly place = computed(() => `${this.message().id}\n${this.part().index}`);
  /** The memory of the session in which the reader ran this block. */
  protected readonly allowed = signal<RanBlocks | undefined>(undefined);
  protected readonly waits = computed(() => {
    const ran = this.ran();
    const part = this.part();
    const { source } = part;
    return this.asks() && this.allowed() !== ran && ran.get(this.place()) !== source &&
      !(whole(part) && ran.get(source) === source);
  });

  constructor() {
    // A streaming update does not restart the wait. Changing sessions,
    // leaving the block or settling the shared import cancels its timer.
    const pending = computed(() =>
      this.chosen() === undefined && !this.waits() && this.part().phase !== 'incomplete'
        ? this.ran() : undefined
    );
    effect(cleanup => {
      // A late import can replace a focused Retry without a click.
      if (untracked(this.timedOut)) untracked(() => this.keepFocus(this.retryButton));
      this.timedOut.set(false);
      if (!pending()) return;
      this.attempt();
      const wait = setTimeout(() => this.timedOut.set(true), 30_000);
      cleanup(() => clearTimeout(wait));
    });
    effect(() => {
      this.attempt();
      const part = this.part();
      const waits = this.waits();
      const ran = this.ran();
      const place = this.place();
      const renderer = this.chosen();
      const message = this.message();
      const labels = this.labels();
      const controls = this.controls();
      untracked(() => {
        // Identical message IDs and source in another thread must not reuse a guest.
        if (this.mountedIn !== ran) {
          this.remove();
          this.component = undefined;
          this.mountedIn = ran;
        }
        if (waits) {
          this.remove();
          return;
        }
        // More of a source that is still arriving is the same block.
        ran.set(whole(part) ? part.source : place, part.source);
        this.allowed.set(ran);
        if (renderer) this.render(renderer.component, {
          part, message, labels,
          options: controls && renderer.withControls ? renderer.withControls(controls) : renderer.options,
        });
        else if (part.phase !== 'incomplete') this.request();
      });
    });
  }

  /** Loads the built-in renderer. Every block of the page shares one. */
  private request(): void {
    this.keepFocus();
    loading ??= this.load()().then((renderer) => builtIn.set(renderer), (cause) => {
      builtIn.set(null);
      this.errors.handleError(new Error(
        'The renderer of interactive blocks did not load. Check that every file of the build is deployed: ' +
        'an old page asks for files that a new deployment removed.', { cause }));
    });
  }

  /** Every block of the page asks for the same file, so a new page is what helps. */
  protected reload(): void {
    location.reload();
  }

  /** Run or Retry is about to go, and may have the focus. */
  private keepFocus(control = this.button): void {
    const button = control()?.nativeElement;
    if (button && button === button.ownerDocument.activeElement) {
      this.start()?.nativeElement.focus({ preventScroll: true });
    }
  }

  private fail(error: unknown, phase: AnswerUiPart['phase']): void {
    this.keepFocus();
    this.failedPhase = phase;
    this.failed.set(true);
    this.errors.handleError(error);
  }

  private render(component: Type<unknown>, inputs: RendererInputs): void {
    if (this.component !== component) {
      // Another component gets its own attempt.
      this.remove();
      this.component = component;
      this.failed.set(false);
    }
    if (inputs.part.phase === 'incomplete') {
      // No provisional control stays active.
      this.remove();
      return;
    }
    if (this.failed()) {
      // One attempt for each phase: more of a streaming source is not a reason to try again.
      if (inputs.part.phase === this.failedPhase) return;
      this.failed.set(false);
    }
    this.keepFocus();
    try {
      const created = !this.ref;
      const ref = (this.ref ??= this.container.createComponent(component));
      for (const [name, value] of Object.entries(inputs)) ref.setInput(name, value);
      // The first check runs here, where a throw can be caught.
      if (created) ref.changeDetectorRef.detectChanges();
    } catch (error) {
      this.remove();
      this.fail(error, inputs.part.phase);
    }
  }

  /** The reader asked for the renderer again. Nothing is requested from the agent. */
  protected retry(): void {
    this.keepFocus(this.retryButton);
    this.failed.set(false);
    this.attempt.update(count => count + 1);
  }

  private remove(): void {
    const ref = this.ref;
    this.ref = undefined;
    try {
      ref?.destroy();
    } catch (error) {
      this.errors.handleError(error);
    }
  }
}
