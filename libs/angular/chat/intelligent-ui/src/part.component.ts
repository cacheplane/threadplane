import {
  ChangeDetectionStrategy,
  Component,
  ErrorHandler,
  ViewContainerRef,
  ViewEncapsulation,
  effect,
  inject,
  input,
  signal,
  untracked,
  type ComponentRef,
  type Type,
} from '@angular/core';
import type { InteractivePart } from '@threadplane/content/messages';
import type { Message } from '@threadplane/core';

/**
 * The fallback strings of `ChatIntelligentUiInputs` in
 * `@threadplane/angular/chat`, which documents them.
 */
export interface IntelligentUiLabels {
  readonly incomplete: string;
  readonly unavailable: string;
  readonly retry: string;
}

/**
 * The members of `ChatIntelligentUiRenderer` in `@threadplane/angular/chat`,
 * which documents them. Structural, so this entry point takes a renderer
 * without importing the chat entry point.
 */
export interface IntelligentUiRenderer {
  readonly component: Type<unknown>;
  readonly accepts: (message: Message) => boolean;
  readonly options?: unknown;
}

/** The inputs chat sets on a renderer component. */
interface RendererInputs {
  readonly part: InteractivePart;
  readonly message: Message;
  readonly options: unknown;
  readonly labels: IntelligentUiLabels;
}

/**
 * Hosts the application's renderer for one interactive block. The Markdown
 * tree creates one host for each `part.key`, so the renderer instance lives
 * exactly as long as the key.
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
  selector: 'chat-intelligent-ui-part',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The Markdown body it sits in is not encapsulated either.
  encapsulation: ViewEncapsulation.None,
  // The host is styled here and not by a style attribute, which a strict
  // Content Security Policy blocks.
  styles: `
    chat-intelligent-ui-part { display: contents; }
    .chat-intelligent-ui__fallback {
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
    .chat-intelligent-ui__fallback .chat-intelligent-ui__status {
      margin: 0;
      color: var(--tplane-chat-text-muted);
      font-size: inherit;
      line-height: inherit;
    }
    .chat-intelligent-ui__retry {
      padding: 0;
      border: 0;
      background: none;
      color: var(--tplane-chat-primary);
      font: inherit;
      text-decoration: underline;
      cursor: pointer;
    }
    .chat-intelligent-ui__retry:focus-visible {
      outline: 2px solid var(--tplane-chat-focus-ring);
      outline-offset: 2px;
      border-radius: var(--tplane-chat-radius-sm);
    }
  `,
  template: `
    @if (part().phase === 'incomplete') {
      <div class="chat-intelligent-ui__fallback">
        <p class="chat-intelligent-ui__status" role="status" data-state="incomplete" [attr.data-reason]="part().reason">{{ labels().incomplete }}</p>
      </div>
    } @else if (failed()) {
      <div class="chat-intelligent-ui__fallback">
        <p class="chat-intelligent-ui__status" role="status" data-state="unavailable">{{ labels().unavailable }}</p>
        <button type="button" class="chat-intelligent-ui__retry" (click)="retry()">{{ labels().retry }}</button>
      </div>
    }
  `,
})
export class ChatIntelligentUiPartComponent {
  readonly part = input.required<InteractivePart>();
  readonly message = input.required<Message>();
  readonly renderer = input.required<IntelligentUiRenderer>();
  readonly labels = input.required<IntelligentUiLabels>();

  protected readonly failed = signal(false);
  // The renderer is inserted as the next sibling of this host element.
  private readonly container = inject(ViewContainerRef);
  private readonly errors = inject(ErrorHandler);
  private ref?: ComponentRef<unknown>;
  private component?: Type<unknown>;
  /** The phase the renderer failed in. */
  private failedPhase?: InteractivePart['phase'];
  private readonly attempt = signal(0);

  constructor() {
    effect(() => {
      this.attempt();
      const part = this.part();
      const renderer = this.renderer();
      const inputs: RendererInputs = {
        part,
        message: this.message(),
        options: renderer.options,
        labels: this.labels(),
      };
      untracked(() => this.render(renderer.component, inputs));
    });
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
    try {
      const created = !this.ref;
      const ref = (this.ref ??= this.container.createComponent(component));
      for (const [name, value] of Object.entries(inputs)) ref.setInput(name, value);
      // The first check runs here, where a throw can be caught.
      if (created) ref.changeDetectorRef.detectChanges();
    } catch (error) {
      this.remove();
      this.failedPhase = inputs.part.phase;
      this.failed.set(true);
      this.errors.handleError(error);
    }
  }

  /** The reader asked for the renderer again. Nothing is requested from the agent. */
  protected retry(): void {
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
