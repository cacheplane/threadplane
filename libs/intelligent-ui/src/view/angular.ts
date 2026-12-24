import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  createComponent,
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
import type { Frame } from '../api.js';
import {
  watchOwn,
  type AnswerBindingOptions,
  type AnswerSource,
} from '../binding.js';
import type { InteractivePart } from '../part-feed.js';
import type { AnswerSettings } from '../settings.js';
import { injectBlock, type AnswerSignals } from '../angular-inject.js';
import {
  createAnswerView,
  type AnswerDomView,
  type AnswerInput,
  type RangeControl,
  type RangeMount,
} from './dom.js';
import { mergeLabels, type AnswerLabels } from './labels.js';
import { createSettingsReporter } from './settings-report.js';
import { installAnswerStyles } from './styles.js';

/**
 * What a range override component declares: one input named `control`, as
 * `input.required<RangeControl>()` or `@Input() control!: RangeControl`.
 */
export interface AnswerRange {
  readonly control: RangeControl | (() => RangeControl);
}
/** Controls an application replaces in the default renderer. */
export interface AnswerComponents {
  /**
   * A standalone component for every range: a range input inside a view and
   * a frame-level slider. It receives the control and nothing else.
   */
  readonly range?: Type<AnswerRange>;
}

/**
 * The default renderer for one frame. Markup is host-owned, every control is
 * named by its label, and focus stays on the same control across revisions.
 * Theme it with `--tp-answer-ink`, `--tp-answer-paper`, `--tp-answer-signal`,
 * `--tp-answer-muted` and `--tp-answer-tint`.
 */
@Component({
  selector: 'tp-answer-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'tp-answer-view' },
  template: '',
})
export class AnswerViewComponent {
  private readonly frameIn = signal<Frame | null>(null);
  private readonly inputIn = signal<AnswerInput>(() => undefined);
  private readonly componentsIn = signal<AnswerComponents | undefined>(
    undefined
  );
  private readonly disabledIn = signal(false);
  @Input() set frame(value: Frame | null | undefined) {
    this.frameIn.set(value ?? null);
  }
  /** `input` from `injectAnswer` or `injectPartAnswer`. */
  @Input() set input(value: AnswerInput) {
    this.inputIn.set(value);
  }
  @Input() set components(value: AnswerComponents | undefined) {
    this.componentsIn.set(value);
  }
  /** Keep the last values on screen and send nothing. */
  @Input() set disabled(value: boolean) {
    this.disabledIn.set(!!value);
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
  private view?: AnswerDomView;
  private range?: Type<AnswerRange>;
  // The override that threw. It is not tried again for every frame.
  private broken?: { readonly range: Type<AnswerRange> | undefined };

  constructor() {
    if (inject(PLATFORM_ID) !== 'browser') return;
    installAnswerStyles(this.host.ownerDocument);
    effect(() => {
      const frame = this.frameIn();
      const input = this.inputIn();
      const disabled = this.disabledIn();
      const range = this.componentsIn()?.range;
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
            this.view = createAnswerView(
              this.host,
              range
                ? { mountRange: (slot, control) => this.mount(range, slot, control) }
                : {}
            );
          }
          this.view.render(frame, input, { disabled });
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
    type: Type<AnswerRange>,
    slot: HTMLElement,
    control: RangeControl
  ): RangeMount {
    const element = slot.ownerDocument.createElement('div');
    element.style.display = 'contents';
    slot.append(element);
    let ref: ComponentRef<AnswerRange> | undefined;
    const destroy = () => {
      ref?.destroy();
      ref = undefined;
      element.remove();
    };
    // A component that threw is removed before the error leaves, so the
    // application never runs change detection on it again.
    const guarded = (work: (ref: ComponentRef<AnswerRange>) => void) => {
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
 * did not finish, or that the compiler or the guest refused, is replaced by
 * a `role="status"` message; a refused block also offers Retry, which runs
 * the same source again locally. Nothing here makes a request or asks a model
 * to repair anything. Bind `[part]` or `[source]`.
 */
@Component({
  selector: 'tp-intelligent-answer',
  standalone: true,
  imports: [AnswerViewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'tp-answer',
    '[attr.aria-busy]': 'provisional()',
    '[attr.data-phase]': 'partIn()?.phase',
    '[attr.data-status]': 'state() === "incomplete" ? "incomplete" : answer.status()',
  },
  template: `
    @switch (state()) {
      @case ('incomplete') {
        <p class="tp-answer__status" role="status">{{ text().incomplete }}</p>
      }
      @case ('failed') {
        <p class="tp-answer__status" role="status">{{ text().unavailable }}</p>
        <button type="button" class="tp-answer__retry" (click)="retry()">{{ text().retry }}</button>
      }
      @case ('usable') {
        <tp-answer-view [frame]="answer.frame()" [input]="send" [components]="componentsIn()" (renderError)="contain($event)" />
      }
      @default {
        <div class="tp-answer__skeleton" role="status" [attr.aria-label]="text().loading"></div>
      }
    }
  `,
})
export class IntelligentAnswerComponent {
  protected readonly partIn = signal<InteractivePart | null>(null);
  private readonly sourceIn = signal<AnswerSource | null>(null);
  protected readonly componentsIn = signal<AnswerComponents | undefined>(
    undefined
  );
  private readonly labelsIn = signal<Partial<AnswerLabels> | undefined>(
    undefined
  );
  private readonly rowIn = signal<string | undefined>(undefined);
  // The overrides whose renderer threw. Other overrides get a new attempt.
  private readonly broken = signal<{
    readonly components: AnswerComponents | undefined;
  } | null>(null);
  private readonly errors = inject(ErrorHandler);
  /** One interactive block of a message row. */
  @Input() set part(value: InteractivePart | null | undefined) {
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
  @Input() set source(value: AnswerSource | null | undefined) {
    this.sourceIn.set(value ?? null);
  }
  @Input() set components(value: AnswerComponents | undefined) {
    this.componentsIn.set(value);
  }
  /** Replaces any of the English strings. */
  @Input() set labels(value: Partial<AnswerLabels> | undefined) {
    this.labelsIn.set(value);
  }
  /**
   * Worker policy, visibility target and runtime loader. Read when a block
   * starts. Under `workers: 'managed'` or `'pooled'` the block watches its
   * own element unless `target` names another.
   */
  @Input() options?: AnswerBindingOptions;
  /**
   * Remembers where people leave the controls. It needs `rowId`. See
   * `createAnswerSettings`.
   */
  @Input() settings?: AnswerSettings;
  private readonly element: HTMLElement = inject(ElementRef).nativeElement;

  /** The headless binding behind this block. */
  readonly answer: AnswerSignals = injectBlock(
    this.partIn,
    this.sourceIn,
    () => watchOwn(this.options, () => this.element) ?? {},
    this.rowIn
  );
  protected readonly text = computed(() => mergeLabels(this.labelsIn()));
  protected readonly state = computed(() =>
    this.partIn()?.phase === 'incomplete'
      ? 'incomplete'
      : this.answer.status() === 'error' || this.failedToRender()
      ? 'failed'
      : this.answer.frame()?.nodes.length
      ? 'usable'
      : 'pending'
  );
  // Streaming and closed blocks can still change or be withdrawn.
  protected readonly provisional = computed(() => {
    const state = this.state();
    if (state === 'incomplete' || state === 'failed') return false;
    const part = this.partIn();
    return part
      ? part.phase !== 'complete'
      : this.answer.status() !== 'ready';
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
  protected readonly send: AnswerInput = (index, value) => {
    this.reporter.used();
    this.answer.input(index, value);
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
    this.broken.set(null);
    this.answer.retry();
  }

  constructor() {
    if (inject(PLATFORM_ID) !== 'browser') return;
    installAnswerStyles(document);
    effect(() => {
      const frame = this.answer.frame();
      this.reporter.frame(this.state() === 'usable' ? frame : null);
    });
    inject(DestroyRef).onDestroy(() => this.reporter.release());
  }
}
