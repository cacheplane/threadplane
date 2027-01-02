import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Input,
  signal,
  type Type,
  ViewChild,
} from '@angular/core';
import type { AnswerUiBindingOptions } from './binding.js';
import type { AnswerUiPart } from './part-feed.js';
// The one module of the renderer this file names. `@defer` turns it into a
// dynamic import, and nothing else here may load a module the renderer also
// loads: see `preload.ts`.
import { AnswerUiBlockComponent } from './view/angular.js';
import type { AnswerUiComponents } from './view/angular.js';
import type { AnswerUiLabels } from './view/labels.js';
import {
  chatLabels,
  chatOptions,
  createPreload,
  RELOAD,
  reloadHost,
  reportRenderer,
  UNLOADED,
  waitForRenderer,
} from './preload.js';
import { chatSettings, type AnswerUiSettings, type SyncControls } from './settings.js';

export type { AnswerUiSources, TraceField } from './api.js';
export type { AnswerUiBindingOptions, AnswerUiEvent, WorkerPolicy } from './binding.js';
export type { AnswerUiPart } from './part-feed.js';
export type { AnswerUiComponents, AnswerUiRange } from './view/angular.js';
export type { RangeControl } from './view/range.js';
export type { AnswerUiLabels } from './view/labels.js';
export {
  createAnswerUiSettings,
  type AnswerUiBlockSettings,
  type AnswerUiControl,
  type AnswerUiControlKind,
  type AnswerUiRendered,
  type AnswerUiSettings,
  type AnswerUiTurn,
  type SyncControls,
} from './settings.js';

interface Registration {
  readonly components?: Omit<AnswerUiComponents, 'sources'>;
  /** Return only evidence this particular message and block may show. */
  readonly sources?: (messageId: string, block: number) => import('./api.js').AnswerUiSources | undefined;
  readonly labels?: Partial<AnswerUiLabels>;
  readonly notices?: boolean;
  readonly options?: AnswerUiBindingOptions;
  readonly settings?: AnswerUiSettings;
  readonly syncControls?: SyncControls;
  readonly answerUiControls?: unknown;
  readonly preload?: () => void;
}
// What the placeholder says before the renderer, which owns the defaults, has
// arrived. The same string as in `defaultLabels`.
const LOADING = 'Loading interactive block';

// Chat creates this host once per block key and sets the four inputs. The
// renderer, the feed and everything behind them load with the first block.
@Component({
  selector: 'tp-deferred-answer-ui-block',
  standalone: true,
  // Not a style attribute: a strict Content Security Policy blocks those.
  styles: ':host { display: contents; }',
  imports: [AnswerUiBlockComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span tabindex="-1" #start></span>
    @defer (on immediate) {
      <tp-answer-ui-block
        [part]="partIn()"
        [rowId]="rowIn()"
        [components]="resolved()"
        [labels]="text()"
        [notices]="registration().notices"
        [options]="registration().options"
        [settings]="stores().settings"
        [controlBinding]="stores().controlBinding"
      />
    } @loading {
      @if (timedOut()) {
        <div class="tp-answer-ui">
          <p class="tp-answer-ui__status" role="status">{{ text().unavailable ?? 'This interactive block is unavailable.' }}</p>
          <button type="button" class="tp-answer-ui__retry" [style.min-height.px]="44"
            #retry (focus)="returnTo = start" (blur)="leftRetry(retry)"
            (click)="timedOut.set(false)">{{ text().retry ?? 'Retry' }}</button>
        </div>
      } @else {
        <!-- The style sheet comes with the renderer, so this keeps its own room.
             It is no status: the renderer's placeholder announces the wait. -->
        <div class="tp-answer-ui" aria-busy="true" [style.min-height.px]="96" #pending>
          <div class="tp-answer-ui__skeleton">{{ text().loading ?? loading }}</div>
        </div>
      }
    } @error {
      <!-- The browser does not ask for the renderer twice, so every block of
           this page ends here. The style sheet did not come either. -->
      <div class="tp-answer-ui" #lost>
        <p class="tp-answer-ui__status" role="status">{{ text().unloaded ?? unloaded }}</p>
        <button type="button" class="tp-answer-ui__retry" [style.min-height.px]="44" (click)="reload()">{{ text().reload ?? again }}</button>
      </div>
    }
  `,
})
class DeferredAnswerUiBlockComponent {
  protected readonly partIn = signal<AnswerUiPart | null>(null);
  protected readonly registration = signal<Registration>({});
  private readonly labelsIn = signal<Partial<AnswerUiLabels> | undefined>(
    undefined
  );
  protected readonly loading = LOADING;
  protected readonly unloaded = UNLOADED;
  protected readonly again = RELOAD;
  protected readonly timedOut = signal(false);
  private stopWaiting?: () => void;
  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopWaiting?.());
  }
  // Only the placeholder changes on Retry. @defer owns the same import.
  @ViewChild('pending') protected set pending(shown: unknown) {
    this.stopWaiting?.();
    this.stopWaiting = shown ? waitForRenderer(() => this.timedOut.set(true)) : undefined;
  }
  // @defer removes Retry before the query updates. Some browsers also blur
  // the button during removal. Only forget focus if the reader moved it.
  protected returnTo?: HTMLElement;
  protected leftRetry(button: HTMLButtonElement) {
    queueMicrotask(() => {
      if (button.isConnected && button.ownerDocument.activeElement !== button)
        this.returnTo = undefined;
    });
  }
  @ViewChild('retry') protected set retryButton(shown: unknown) {
    if (shown || !this.returnTo) return;
    const doc = this.returnTo.ownerDocument;
    if (doc.activeElement === doc.body) this.returnTo.focus({ preventScroll: true });
    this.returnTo = undefined;
  }
  // Angular says nothing about a failed import that has an `@error` block.
  @ViewChild('lost') protected set lost(shown: unknown) {
    if (shown) reportRenderer();
  }
  protected reload() {
    reloadHost(this.registration().options);
  }
  @Input({ required: true }) set part(value: AnswerUiPart) {
    this.partIn.set(value);
    this.prepare();
  }
  // A block key is unique only within its message.
  protected readonly rowIn = signal<string | undefined>(undefined);
  private readonly source = signal<unknown>(undefined);
  protected readonly stores = computed(() => chatSettings(
    this.registration(), this.registration().answerUiControls, this.source(), this.partIn()
  ));
  /** The assistant message that contains the block. Its id tells blocks of two messages apart. */
  @Input() set message(value: unknown) {
    this.source.set(value);
    const id = (value as { readonly id?: unknown } | null | undefined)?.id;
    this.rowIn.set(typeof id === 'string' ? id : undefined);
  }
  @Input() set options(value: unknown) {
    this.registration.set(
      value && typeof value === 'object' ? (value as Registration) : {}
    );
    this.prepare();
  }
  // A block that did not finish has nothing to compile or run.
  private prepare() {
    const part = this.partIn();
    if (part && part.phase !== 'incomplete') this.registration().preload?.();
  }
  @Input() set labels(value: Partial<AnswerUiLabels> | undefined) {
    this.labelsIn.set(value);
  }
  protected readonly resolved = computed(() => {
    const { components, sources } = this.registration();
    const id = this.rowIn();
    const part = this.partIn();
    const allowed = id && part ? sources?.(id, part.index) : undefined;
    return allowed || (components && 'sources' in components)
      ? { ...components, sources: allowed || undefined } : components;
  });
  // The chat's strings, then the registration's own. The renderer fills in
  // the rest.
  protected readonly text = computed(() => {
    const labels: { -readonly [K in keyof AnswerUiLabels]?: string } = {};
    for (const source of [this.labelsIn(), this.registration().labels])
      for (const [key, value] of Object.entries(source ?? {}))
        if (typeof value === 'string')
          labels[key as keyof AnswerUiLabels] = value;
    return labels as Partial<AnswerUiLabels>;
  });
}

/** Options for `answerUi()` that control which blocks Angular chat runs and how it renders them. */
export interface AnswerUiOptions<M> {
  /**
   * The authorization. Return true only for a message the application trusts
   * by provenance, never because of what its text says. Its answer decides
   * alone: an accepted block runs at once, and any other stays code. It is
   * read in a reactive context: read a signal inside it when trust can change
   * without a new message.
   *
   * Leave it out for the chat's own rule: a block runs by itself in a reply
   * this page saw arrive, and waits for a click in any other message.
   */
  readonly accepts?: (message: M) => boolean;
  /** Replace selected controls of the default renderer. */
  readonly components?: Omit<AnswerUiComponents, 'sources'>;
  /** Return only evidence this particular message and block may show. */
  readonly sources?: (messageId: string, block: number) => import('./api.js').AnswerUiSources | undefined;
  /** Replaces the chat's strings for these blocks. */
  readonly labels?: Partial<AnswerUiLabels>;
  /**
   * False says nothing beside a control whose change the answer undid, for
   * an application that tells people itself.
   */
  readonly notices?: boolean;
  /**
   * Worker policy and runtime loader for every block. `workers` chooses how
   * blocks hold their workers. Left out, chat blocks are `'managed'`: a
   * block keeps a dedicated worker while it is on screen, and off screen its
   * state is saved in memory and restored on return. `'visible'` waits to
   * start each worker until the block enters view. `'always'` keeps every
   * worker for as long as its block is mounted, and `'pooled'` shares two
   * workers among all blocks. See `WorkerPolicy`.
   *
   * @example
   * ```ts
   * readonly answers = answerUi({ options: { workers: 'always' } });
   * ```
   */
  readonly options?: AnswerUiBindingOptions;
  /**
   * An app-owned store remains manual unless you explicitly opt into sync.
   * Remove the app's submit-time read when transferring ownership to Chat.
   */
  readonly settings?: AnswerUiSettings;
  /** Sync public controls on explicit turns with a verified receiver. Defaults
   * to true without a manual store. False keeps rendering local. */
  readonly syncControls?: SyncControls;
}
/** The value of `[answerUi]` on `<chat>`, `<chat-popup>` and `<chat-sidebar>`. */
export interface AnswerUiRenderer<M> {
  readonly component: Type<unknown>;
  /** Present only when the registration was given `accepts`. */
  readonly accepts?: (message: M) => boolean;
  readonly options?: unknown;
  /** @internal Scope the stock renderer's options to the mounted session. */
  readonly withControls?: (hook: unknown) => unknown;
  /** What chat itself shows in place of a block. Present only when the registration was given `labels`. */
  readonly labels?: Partial<
    Pick<
      AnswerUiLabels,
      'incomplete' | 'unavailable' | 'retry' | 'waiting' | 'run'
    >
  >;
}

/**
 * Register Answer UI with stock Angular chat:
 * `<chat [answerUi]="answers" />`. Calling this loads nothing. The
 * renderer, the compiler, the runtime and the guest engine start loading
 * together when chat hands over the first authorized block, which is when
 * its fence opens. A transcript without such a block loads none of them.
 */
export function answerUi<M extends { readonly id: string }>(
  options: AnswerUiOptions<M> & { readonly accepts: (message: M) => boolean }
): AnswerUiRenderer<M> & { readonly accepts: (message: M) => boolean };
export function answerUi<M extends { readonly id: string }>(
  options?: AnswerUiOptions<M>
): AnswerUiRenderer<M>;
export function answerUi<M extends { readonly id: string }>(
  options: AnswerUiOptions<M> = {}
): AnswerUiRenderer<M> {
  const { accepts, components, labels, notices, settings } = options;
  const binding = chatOptions(options.options);
  const registration: Registration = {
    sources: options.sources,
    components,
    labels,
    notices,
    options: binding,
    settings,
    syncControls: options.syncControls,
    preload: createPreload(binding),
  };
  return {
    component: DeferredAnswerUiBlockComponent,
    ...(accepts ? { accepts } : {}),
    options: registration,
    withControls: answerUiControls => ({ ...registration, answerUiControls }),
    ...chatLabels(labels),
  };
}
