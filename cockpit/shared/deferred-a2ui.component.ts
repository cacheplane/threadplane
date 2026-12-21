import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { A2uiMessageSurfacesComponent } from '@threadplane/angular/a2ui';
import type { A2uiRendererOptions } from '@threadplane/angular/a2ui';
import type { ChatA2uiInputs, ChatA2uiRenderer } from '@threadplane/angular/chat';
import type { basicCatalogId } from '@threadplane/a2ui';

// Advertise Basic without importing the engine into the initial bundle.
const basic: typeof basicCatalogId =
  'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
export const flightCapabilities = {
  '1.0': { supportedCatalogIds: [basic] },
};

// Chat creates this host only for an A2UI message. Keep the latest streaming
// inputs available while Angular downloads the protocol engine and Basic views.
@Component({
  selector: 'app-deferred-a2ui',
  standalone: true,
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
    } @loading {
      <span role="status">Loading form…</span>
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

export const deferredA2ui: ChatA2uiRenderer = {
  component: DeferredA2uiComponent,
};
