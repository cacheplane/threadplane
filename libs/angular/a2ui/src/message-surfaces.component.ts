import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ErrorHandler,
  Injector,
  inject,
  runInInjectionContext,
  effect,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { ChatA2uiRenderer } from '@threadplane/angular/chat';
import type { RenderEvent, ViewRegistry } from '@threadplane/angular/render';
import type { RuntimeOptions, A2uiActionMessage } from '@threadplane/a2ui';
import {
  createA2uiMessageReader,
  type A2uiSurfaces,
} from '@threadplane/content/a2ui';
import {
  A2uiV1SurfaceComponent,
  type A2uiV1Catalogs,
} from './native-surface.component';
import { a2uiBasicCatalog } from './catalog/index';

/** Basic overrides, explicitly registered extension views and session options for Angular chat. */
export interface A2uiRendererOptions {
  readonly catalog?: ViewRegistry;
  readonly catalogs?: A2uiV1Catalogs;
  readonly runtime?: RuntimeOptions;
  /** Event names routed exclusively to the matching Chat handlers when no custom transport is set. */
  readonly localEvents?: readonly string[];
}

/** Renders the completed 1.0 lines of one assistant message. */
@Component({
  selector: 'a2ui-message-surfaces',
  standalone: true,
  imports: [A2uiV1SurfaceComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if(rejected()){<span role="status"
      >This interactive message is unavailable.</span
    >} @if(store();as session){@for(id of ids();track id){
    <a2ui-v1-surface
      [runtime]="session.runtime"
      [surfaceId]="id"
      [attr.inert]="pending() ? '' : null"
      [attr.aria-busy]="pending() ? 'true' : null"
      [catalog]="options()?.catalog ?? basic"
      [catalogs]="options()?.catalogs ?? {}"
    />
    }}`,
})
export class A2uiMessageSurfacesComponent {
  readonly source = input.required<string>();
  readonly streaming = input(false);
  readonly options = input<A2uiRendererOptions>();
  readonly handlers = input<
    Record<string, (params: Record<string, unknown>) => unknown>
  >({});
  readonly messageIndex = input(0);
  readonly submitAction = input<(message: A2uiActionMessage) => void>(
    () => undefined
  );
  readonly emitEvent = input<
    (event: RenderEvent, messageIndex: number, surfaceId: string) => void
  >(() => undefined);
  private readonly injector = inject(Injector);
  private readonly errors = inject(ErrorHandler);
  protected readonly basic = a2uiBasicCatalog();
  protected readonly store = signal<A2uiSurfaces | undefined>(undefined);
  protected readonly pending = signal(false);
  protected readonly ids = signal<string[]>([]);
  protected readonly rejected = signal(false);
  private runtimeOptions(): RuntimeOptions {
    const runtime = this.options()?.runtime;
    return {
      ...runtime,
      send: (frame, metadata) => {
        if (runtime?.send) return runtime.send(frame, metadata);
        if ('action' in frame) return this.dispatchAction(frame);
      },
    };
  }

  private dispatchAction(frame: A2uiActionMessage) {
    const { name } = frame.action;
    if (!this.options()?.localEvents?.includes(name))
      return this.submitAction()(frame);
    // Do not expose unrelated Chat handlers or send local parameters to the agent.
    const handlers = this.handlers();
    if (!Object.hasOwn(handlers, name) || typeof handlers[name] !== 'function')
      return;
    return this.runLocal(frame, handlers[name]);
  }

  private async runLocal(
    frame: A2uiActionMessage,
    handler: (params: Record<string, unknown>) => unknown
  ) {
    const { name, context, surfaceId } = frame.action;
    const store = this.store();
    const generation = store?.runtime.surface(surfaceId)?.generation;
    const index = this.messageIndex();
    try {
      const result = await runInInjectionContext(this.injector, () =>
        handler(context)
      );
      if (
        this.store() === store &&
        store?.runtime.surface(surfaceId)?.generation === generation
      ) {
        this.emitEvent()(
          { type: 'handler', action: name, params: context, result },
          index,
          surfaceId
        );
      }
    } catch (error) {
      this.errors.handleError(error);
    }
  }

  constructor() {
    const reader = createA2uiMessageReader();
    inject(DestroyRef).onDestroy(() => reader.dispose());
    effect(() => {
      const source = this.source();
      const streaming = this.streaming();
      const runtime = this.runtimeOptions();
      untracked(() => {
        const { store, rejected } = reader.read(source, streaming, runtime);
        this.store.set(rejected ? undefined : store);
        this.rejected.set(rejected);
        this.ids.set(store.getSnapshot().surfaces.map((s) => s.surfaceId));
      });
    });
    effect((cleanup) => {
      const store = this.store();
      const refresh = () =>
        this.pending.set(store?.getSnapshot().actionPending === true);
      refresh();
      if (store) cleanup(store.subscribe(refresh));
    });
  }
}

/** Pass experimentalFoundation() here to enable its catalog for this chat. */
export function a2uiRenderer(options?: A2uiRendererOptions): ChatA2uiRenderer {
  return { component: A2uiMessageSurfacesComponent, options };
}
