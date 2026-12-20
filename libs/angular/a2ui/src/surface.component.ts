import {
  Component,
  computed,
  effect,
  input,
  output,
  ChangeDetectionStrategy,
} from '@angular/core';
import type { ViewRegistry } from '@threadplane/angular/render';
import type {
  A2uiRuntime,
  A2uiActionMessage,
  A2uiErrorMessage,
  A2uiSurface,
} from '@threadplane/a2ui';
import { replayA2uiSurface } from '@threadplane/content/a2ui';
import {
  A2uiV1SurfaceComponent,
  type A2uiV1Catalogs,
} from './native-surface.component';
import type { A2uiSurfaceState } from './surface-store';
import { a2uiBasicCatalog } from './catalog/index';

/** Render a session surface by ID, a live store state, or a detached read-only snapshot. */
@Component({
  selector: 'a2ui-surface',
  standalone: true,
  imports: [A2uiV1SurfaceComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if(current();as session){@if(id();as key){<a2ui-v1-surface
      [runtime]="session"
      [surfaceId]="key"
      [catalog]="catalog()"
      [catalogs]="catalogs()"
    />}}`,
})
export class A2uiSurfaceComponent {
  readonly runtime = input<A2uiRuntime>();
  readonly surfaceId = input<string>();
  readonly surface = input<A2uiSurface>();
  readonly state = input<A2uiSurfaceState>();
  readonly catalog = input<ViewRegistry>(a2uiBasicCatalog());
  readonly catalogs = input<A2uiV1Catalogs>({});
  readonly action = output<A2uiActionMessage>();
  readonly validationError = output<A2uiErrorMessage>();
  protected readonly id = computed(
    () =>
      this.state()?.surface.surfaceId ??
      this.surfaceId() ??
      this.surface()?.surfaceId
  );
  private readonly replay = computed(() => {
    const surface = this.surface();
    return surface && !this.state() && !this.runtime()
      ? replayA2uiSurface(surface)
      : undefined;
  });
  protected readonly current = computed(
    () => this.state()?.store.runtime ?? this.runtime() ?? this.replay()
  );
  constructor() {
    effect((cleanup) => {
      const session = this.replay();
      if (session) cleanup(() => session.dispose());
    });
    effect((cleanup) => {
      const state = this.state();
      if (!state) return;
      cleanup(
        state.store.listen((frame) => {
          if (
            'action' in frame &&
            frame.action.surfaceId === state.surface.surfaceId
          )
            this.action.emit(frame);
          if (
            'error' in frame &&
            frame.error.surfaceId === state.surface.surfaceId
          )
            this.validationError.emit(frame);
        })
      );
    });
  }
}
