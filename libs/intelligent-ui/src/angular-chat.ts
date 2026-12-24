import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Input,
  signal,
  type Type,
} from '@angular/core';
import type { AnswerBindingOptions } from './binding.js';
import type { InteractivePart } from './part-feed.js';
// The one module of the renderer this file names. `@defer` turns it into a
// dynamic import, and nothing else here may load a module the renderer also
// loads: see `preload.ts`.
import { IntelligentAnswerComponent } from './view/angular.js';
import type { AnswerComponents } from './view/angular.js';
import type { AnswerLabels } from './view/labels.js';
import { chatOptions, createPreload } from './preload.js';
import type { AnswerSettings } from './settings.js';

export type { AnswerBindingOptions, WorkerPolicy } from './binding.js';
export type { InteractivePart } from './part-feed.js';
export type { AnswerComponents, AnswerRange } from './view/angular.js';
export type { RangeControl } from './view/range.js';
export type { AnswerLabels } from './view/labels.js';
export {
  createAnswerSettings,
  type AnswerBlockSettings,
  type AnswerControl,
  type AnswerSettings,
} from './settings.js';

interface Registration {
  readonly components?: AnswerComponents;
  readonly labels?: Partial<AnswerLabels>;
  readonly options?: AnswerBindingOptions;
  readonly settings?: AnswerSettings;
  readonly preload?: () => void;
}
// What the placeholders say before the renderer, which owns the defaults,
// has arrived. The same strings as `defaultLabels`.
const LOADING = 'Loading interactive block';
const UNAVAILABLE = 'This interactive block is unavailable.';

// Chat creates this host once per block key and sets the four inputs. The
// renderer, the feed and everything behind them load with the first block.
@Component({
  selector: 'tp-deferred-intelligent-answer',
  standalone: true,
  host: { style: 'display: contents' },
  imports: [IntelligentAnswerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @defer (on immediate) {
      <tp-intelligent-answer
        [part]="partIn()"
        [rowId]="rowIn()"
        [components]="registration().components"
        [labels]="text()"
        [options]="registration().options"
        [settings]="registration().settings"
      />
    } @loading {
      <div class="tp-answer" aria-busy="true">
        <div class="tp-answer__skeleton" role="status" [attr.aria-label]="text().loading ?? loading"></div>
      </div>
    } @error {
      <p class="tp-answer__status" role="status">{{ text().unavailable ?? unavailable }}</p>
    }
  `,
})
class DeferredIntelligentAnswerComponent {
  protected readonly partIn = signal<InteractivePart | null>(null);
  protected readonly registration = signal<Registration>({});
  private readonly labelsIn = signal<Partial<AnswerLabels> | undefined>(
    undefined
  );
  protected readonly loading = LOADING;
  protected readonly unavailable = UNAVAILABLE;
  @Input({ required: true }) set part(value: InteractivePart) {
    this.partIn.set(value);
    this.prepare();
  }
  // A block key is unique only within its message.
  protected readonly rowIn = signal<string | undefined>(undefined);
  /** The assistant message that contains the block. Its id tells blocks of two messages apart. */
  @Input() set message(value: unknown) {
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
  @Input() set labels(value: Partial<AnswerLabels> | undefined) {
    this.labelsIn.set(value);
  }
  // The chat's strings, then the registration's own. The renderer fills in
  // the rest.
  protected readonly text = computed(() => {
    const labels: { -readonly [K in keyof AnswerLabels]?: string } = {};
    for (const source of [this.labelsIn(), this.registration().labels])
      for (const [key, value] of Object.entries(source ?? {}))
        if (typeof value === 'string')
          labels[key as keyof AnswerLabels] = value;
    return labels as Partial<AnswerLabels>;
  });
}

export interface IntelligentUiRendererOptions<M> {
  /**
   * The authorization. Return true only for a message the application trusts
   * by provenance, never because of what its text says. It is read in a
   * reactive context: read a signal inside it when trust can change without
   * a new message.
   */
  readonly accepts: (message: M) => boolean;
  /** Replace selected controls of the default renderer. */
  readonly components?: AnswerComponents;
  /** Replaces the chat's strings for these blocks. */
  readonly labels?: Partial<AnswerLabels>;
  /**
   * Worker policy and runtime loader for every block. `workers` chooses how
   * blocks hold their workers. Left out, chat blocks are `'managed'`: a
   * block keeps a dedicated worker while it is on screen, and off screen its
   * state is saved in memory and restored on return. `'always'` keeps every
   * worker for as long as its block is mounted, and `'pooled'` shares two
   * workers among all blocks. See `WorkerPolicy`.
   *
   * @example
   * ```ts
   * readonly answers = intelligentUiRenderer({ accepts, options: { workers: 'always' } });
   * ```
   */
  readonly options?: AnswerBindingOptions;
  /**
   * Remembers where people leave the controls of these blocks, for the next
   * message. Left out, nothing is remembered. See `createAnswerSettings`.
   */
  readonly settings?: AnswerSettings;
}
/** The value of `[intelligentUi]` on `<chat>`, `<chat-popup>` and `<chat-sidebar>`. */
export interface IntelligentUiRenderer<M> {
  readonly component: Type<unknown>;
  readonly accepts: (message: M) => boolean;
  readonly options?: unknown;
}

/**
 * Register Intelligent UI with stock Angular chat:
 * `<chat [intelligentUi]="answers" />`. Calling this loads nothing. The
 * renderer, the compiler, the runtime and the guest engine start loading
 * together when chat hands over the first authorized block, which is when
 * its fence opens. A transcript without such a block loads none of them.
 */
export function intelligentUiRenderer<M extends { readonly id: string }>(
  options: IntelligentUiRendererOptions<M>
): IntelligentUiRenderer<M> {
  const { accepts, components, labels, settings } = options;
  const binding = chatOptions(options.options);
  const registration: Registration = {
    components,
    labels,
    options: binding,
    settings,
    preload: createPreload(binding),
  };
  return {
    component: DeferredIntelligentAnswerComponent,
    accepts,
    options: registration,
  };
}
