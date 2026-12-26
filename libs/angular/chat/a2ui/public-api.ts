import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { A2uiMessageSurfacesComponent } from '@threadplane/angular/a2ui';
import type { A2uiRendererOptions } from '@threadplane/angular/a2ui';
import type {
  ChatA2uiInputs,
  ChatA2uiRenderer,
} from '@threadplane/angular/chat';

export { a2uiRendererCapabilities } from './capabilities';
export type { A2uiRendererOptions } from '@threadplane/angular/a2ui';

// Chat creates this host only for an A2UI message. Keep the latest streaming
// inputs available while Angular downloads the protocol engine and Basic views.
@Component({
  selector: 'chat-deferred-a2ui',
  standalone: true,
  // Not a style attribute: a strict Content Security Policy blocks those.
  styles: ':host { display: contents; }',
  imports: [A2uiMessageSurfacesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @defer (on immediate) {
      <a2ui-message-surfaces
        [source]="source()"
        [streaming]="streaming()"
        [options]="options()"
        [handlers]="handlers()"
        [messageIndex]="messageIndex()"
        [submitAction]="submitAction()"
        [emitEvent]="emitEvent()"
      />
    } @loading (after 150ms) {
      <span role="status">Loading interactive message…</span>
    } @error {
      <span role="status">This interactive message is unavailable.</span>
    }
  `,
})
class DeferredA2uiComponent {
  readonly source = input.required<string>();
  readonly streaming = input.required<boolean>();
  readonly options = input<A2uiRendererOptions>();
  readonly handlers = input.required<ChatA2uiInputs['handlers']>();
  readonly messageIndex = input.required<number>();
  readonly submitAction = input.required<ChatA2uiInputs['submitAction']>();
  readonly emitEvent = input.required<ChatA2uiInputs['emitEvent']>();
}

/** Load Basic on the first A2UI message. Pass experimentalFoundation() to opt in to Foundation. */
export function a2uiRenderer(options?: A2uiRendererOptions): ChatA2uiRenderer {
  return { component: DeferredA2uiComponent, options };
}
