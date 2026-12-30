import {
  afterNextRender,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  createComponent,
  CSP_NONCE,
  type ComponentRef,
  DestroyRef,
  effect,
  ElementRef,
  EnvironmentInjector,
  ErrorHandler,
  EventEmitter,
  inject,
  Injector,
  Input,
  Output,
  PLATFORM_ID,
  signal,
  untracked,
  type Type,
} from '@angular/core';
import type { AnswerUiSources, Frame, InputRejection } from '../api.js';
import {
  reloadPage,
  watchOwn,
  type AnswerUiBindingOptions,
  type AnswerUiSource,
} from '../binding.js';
import type { AnswerUiPart } from '../part-feed.js';
import type { AnswerUiSettings, ControlBinding } from '../settings.js';
import { injectBlock, type AnswerUiSignals } from '../angular-inject.js';
import {
  blockState,
  createAnswerUiView,
  type AnswerUiDomView,
  type AnswerUiInput,
  type AnswerUiViewState,
  type RangeControl,
  type RangeMount,
} from './dom.js';
import { focusBlock, keepFocus } from './focus.js';
import { mergeLabels, type AnswerUiLabels } from './labels.js';
import { createSettingsReporter } from './settings-report.js';
import { installAnswerUiStyles } from './styles.js';

/**
 * What a range override component declares: one input named `control`, as
 * `input.required<RangeControl>()` or `@Input() control!: RangeControl`.
 */
export interface AnswerUiRange {
  readonly control: RangeControl | (() => RangeControl);
}
/** Controls an application replaces in the default renderer. */
export interface AnswerUiComponents {
  /** Approved evidence for this block only. Replace the map to revoke a grant. */
  readonly sources?: AnswerUiSources;
  /**
   * A standalone component for every range: a range input inside a view and
   * a frame-level slider. It receives the control and nothing else.
   */
  readonly range?: Type<AnswerUiRange>;
}

type Given = AnswerUiViewState & {
  readonly frame: Frame | null;
  readonly input: AnswerUiInput;
  readonly components?: AnswerUiComponents;
};

/**
 * The default renderer for one frame. Markup is host-owned, every control is
 * named by its label, and focus stays on the same control across revisions.
 * Theme it with `--tp-answer-ui-ink`, `-paper`, `-signal`, `-muted` and `-tint`.
 */
@Component({
  selector: 'tp-answer-ui-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'tp-answer-ui-view' },
  template: '',
})
export class AnswerUiViewComponent {
  private readonly given = signal<Given>({
    frame: null,
    input: () => undefined,
  });
  private give(next: Partial<Given>) {
    this.given.update((given) => ({ ...given, ...next }));
  }
  @Input() set frame(value: Frame | null | undefined) {
    this.give({ frame: value ?? null });
  }
  /** `input` from `injectAnswerUi` or `injectAnswerUiPart`. */
  @Input() set input(input: AnswerUiInput) {
    this.give({ input });
  }
  @Input() set components(components: AnswerUiComponents | undefined) {
    this.give({ components });
  }
  /** Keep the last values on screen and send nothing. */
  @Input() set disabled(disabled: boolean) {
    this.give({ disabled });
  }
  /**
   * `rejection` from the same binding. The view then says beside the control
   * that a change was undone. Leave it out to handle that yourself.
   */
  @Input() set rejection(rejection: InputRejection | null | undefined) {
    this.give({ rejection });
  }
  /** Replaces the English of that text. */
  @Input() set labels(labels: Partial<AnswerUiLabels> | undefined) {
    this.give({ labels });
  }
  /**
   * A control override threw while it was created or rendered. The view is
   * empty from then on, until `components` changes. Show your own fallback.
   */
  @Output() readonly renderError = new EventEmitter<unknown>();

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly app = inject(ApplicationRef);
  private readonly environment = inject(EnvironmentInjector);
  private readonly injector = inject(Injector);
  private view?: AnswerUiDomView;
  private range?: Type<AnswerUiRange>;
  // The override that threw. It is not tried again for every frame.
  private broken?: { readonly range: Type<AnswerUiRange> | undefined };

  constructor() {
    if (inject(PLATFORM_ID) !== 'browser') return;
    installAnswerUiStyles(this.host.ownerDocument, {
      nonce: inject(CSP_NONCE) ?? undefined,
    });
    effect(() => {
      const { frame, input, components, ...state } = this.given();
      const range = components?.range;
      untracked(() => {
        if (this.broken) {
          if (this.broken.range === range) return;
          this.broken = undefined;
        }
        // Angular has no error boundary. A throw from an application's
        // override must not leave half a view or reach the next frame.
        try {
          if (!this.view || range !== this.range) {
            this.view?.destroy();
            this.range = range;
            this.view = createAnswerUiView(
              this.host,
              range
                ? { mountRange: (slot, control) => this.mount(range, slot, control) }
                : {}
            );
          }
          this.view.render(frame, input, { ...state, sources: components?.sources });
        } catch (error) {
          this.broken = { range };
          this.discard();
          this.renderError.emit(error);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => this.discard());
  }

  private discard() {
    const view = this.view;
    this.view = undefined;
    try {
      view?.destroy();
    } catch {
      // The view is already unusable.
    }
    this.host.replaceChildren();
  }

  // One component per range item, in the element the shared renderer made.
  private mount(
    type: Type<AnswerUiRange>,
    slot: HTMLElement,
    control: RangeControl
  ): RangeMount {
    const element = slot.ownerDocument.createElement('div');
    element.style.display = 'contents';
    slot.append(element);
    let ref: ComponentRef<AnswerUiRange> | undefined;
    const destroy = () => {
      ref?.destroy();
      ref = undefined;
      element.remove();
    };
    // A component that threw is removed before the error leaves, so the
    // application never runs change detection on it again.
    const guarded = (work: (ref: ComponentRef<AnswerUiRange>) => void) => {
      try {
        if (ref) work(ref);
      } catch (error) {
        destroy();
        throw error;
      }
    };
    try {
      ref = createComponent(type, {
        environmentInjector: this.environment,
        elementInjector: this.injector,
        hostElement: element,
      });
    } catch (error) {
      destroy();
      throw error;
    }
    guarded((made) => {
      made.setInput('control', control);
      made.changeDetectorRef.detectChanges();
      this.app.attachView(made.hostView);
    });
    return {
      update(next) {
        guarded((made) => {
          made.setInput('control', next);
          made.changeDetectorRef.detectChanges();
        });
      },
      destroy,
    };
  }
}

/**
 * The ready-made block: a placeholder until the first usable frame, then live
 * controls. A block that can still change is marked `aria-busy`. A block that
 * did not finish, does not compile or fails is replaced by a
 * `role="status"` message. A failure also offers Retry, which runs the same
 * source again locally. A file that did not load asks for a new page. Nothing
 * here makes a request or asks a model to repair anything. Bind `[part]` or `[source]`.
 */
@Component({
  selector: 'tp-answer-ui-block',
  standalone: true,
  imports: [AnswerUiViewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'tp-answer-ui',
    '[attr.aria-busy]': 'state().busy',
    '[attr.data-phase]': 'partIn()?.phase',
    '[attr.data-status]': 'state().status',
  },
  template: `
    @switch (state().shows) {
      @case ('incomplete') {
        <p class="tp-answer-ui__status" role="status">{{ text().incomplete }}</p>
      }
      @case ('refused') {
        <p class="tp-answer-ui__status" role="status">{{ text().unavailable }}</p>
      }
      @case ('failed') {
        <p class="tp-answer-ui__status" role="status">{{ text().unavailable }}</p>
        <button type="button" class="tp-answer-ui__retry" (click)="retry()">{{ text().retry }}</button>
      }
      @case ('unloaded') {
        <p class="tp-answer-ui__status" role="status">{{ text().unloaded }}</p>
        <button type="button" class="tp-answer-ui__retry" (click)="reload()">{{ text().reload }}</button>
      }
      @case ('usable') {
        <tp-answer-ui-view [frame]="answer.frame()" [input]="send" [components]="componentsIn()" [rejection]="notices === false ? null : answer.rejection()" [labels]="text()" (renderError)="contain($event)" />
      }
      @default {
        <div class="tp-answer-ui__skeleton" role="status">{{ text().loading }}</div>
      }
    }
  `,
})
export class AnswerUiBlockComponent {
  protected readonly partIn = signal<AnswerUiPart | null>(null);
  private readonly sourceIn = signal<AnswerUiSource | null>(null);
  protected readonly componentsIn = signal<AnswerUiComponents | undefined>(
    undefined
  );
  private readonly labelsIn = signal<Partial<AnswerUiLabels> | undefined>(
    undefined
  );
  private readonly rowIn = signal<string | undefined>(undefined);
  private readonly settingsIn = signal<AnswerUiSettings | undefined>(undefined);
  private readonly controlsIn = signal<ControlBinding | undefined>(undefined);
  /** @internal */
  @Input() set controlBinding(value: ControlBinding | undefined) {
    this.controlsIn.set(value);
  }
  // The overrides whose renderer threw. Other overrides get a new attempt.
  private readonly broken = signal<{
    readonly components: AnswerUiComponents | undefined;
  } | null>(null);
  private readonly errors = inject(ErrorHandler);
  /** One interactive block of a message row. */
  @Input() set part(value: AnswerUiPart | null | undefined) {
    this.partIn.set(value ?? null);
  }
  /**
   * The id of that row. `part.key` is unique only within one message, so
   * bind this whenever one block can be handed blocks of different messages.
   */
  @Input() set rowId(value: string | null | undefined) {
    this.rowIn.set(value ?? undefined);
  }
  /** An endpoint, a response factory, compiler programs or a feed. */
  @Input() set source(value: AnswerUiSource | null | undefined) {
    this.sourceIn.set(value ?? null);
  }
  @Input() set components(value: AnswerUiComponents | undefined) {
    this.componentsIn.set(value);
  }
  /** Replaces any of the English strings. */
  @Input() set labels(value: Partial<AnswerUiLabels> | undefined) {
    this.labelsIn.set(value);
  }
  /** False says nothing beside a control whose change was undone. */
  @Input() notices?: boolean;
  /**
   * Worker policy, visibility target and runtime loader. Read when a block
   * starts. Under `workers: 'managed'`, `'visible'` or `'pooled'` the block watches its
   * own element unless `target` names another.
   */
  @Input() options?: AnswerUiBindingOptions;
  /**
   * Remembers where people leave the controls. It needs `rowId`. See
   * `createAnswerUiSettings`.
   */
  @Input() set settings(value: AnswerUiSettings | undefined) {
    this.settingsIn.set(value);
  }
  get settings() {
    return this.settingsIn();
  }
  private readonly element: HTMLElement = inject(ElementRef).nativeElement;

  /** The headless binding behind this block. */
  readonly answer: AnswerUiSignals = injectBlock(
    this.partIn,
    this.sourceIn,
    () => watchOwn(this.options, () => this.element) ?? {},
    this.rowIn
  );
  protected readonly text = computed(() => mergeLabels(this.labelsIn()));
  protected readonly state = computed(() => {
    const status = this.answer.status();
    return blockState(
      { status, frame: this.answer.frame(), error: this.answer.error() },
      this.partIn()?.phase,
      status === 'error' || this.failedToRender()
    );
  });

  private readonly reporter = createSettingsReporter(
    () => this.settings,
    () => {
      const part = untracked(this.partIn);
      return part
        ? { message: untracked(this.rowIn), block: part.index }
        : undefined;
    }
  );
  protected readonly send: AnswerUiInput = (index, value) => {
    this.reporter.used();
    return this.answer.input(index, value);
  };

  private failedToRender() {
    const broken = this.broken();
    return !!broken && broken.components === this.componentsIn();
  }
  /** The default renderer threw. Show the fallback and tell the application. */
  protected contain(error: unknown) {
    this.broken.set({ components: this.componentsIn() });
    this.errors.handleError(error);
  }
  /** Compile and run the same source again, and render it again. */
  protected retry() {
    // The button that was pressed is about to go.
    focusBlock(this.element);
    this.broken.set(null);
    this.answer.retry();
  }

  protected reload() {
    reloadPage(this.options);
  }

  constructor() {
    if (inject(PLATFORM_ID) !== 'browser') return;
    installAnswerUiStyles(document, { nonce: inject(CSP_NONCE) ?? undefined });
    effect(() => {
      const frame = this.answer.frame();
      this.reporter.frame(
        this.state().shows === 'usable' ? frame : null,
        this.partIn()?.phase === 'complete' && this.answer.status() === 'ready',
        this.answer.rejection(),
        this.controlsIn()
      );
    });
    afterNextRender(() =>
      keepFocus(this.element, () => {
        const part = untracked(this.partIn);
        return part ? { row: untracked(this.rowIn), part } : undefined;
      })
    );
    inject(DestroyRef).onDestroy(() => this.reporter.release());
  }
}
