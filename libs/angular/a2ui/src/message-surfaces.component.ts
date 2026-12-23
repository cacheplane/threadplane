import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  effect,
  input,
  isDevMode,
  signal,
  untracked,
} from '@angular/core';
import type { ChatA2uiRenderer } from '@threadplane/angular/chat';
import type { RenderEvent, ViewRegistry } from '@threadplane/angular/render';
import type { RuntimeOptions, A2uiActionMessage } from '@threadplane/a2ui';
import {
  ɵremoveA2uiMessageReport,
  ɵwriteA2uiMessageReport,
} from '@threadplane/angular/chat/shared';
import {
  createA2uiMessageReader,
  type A2uiSurfaces,
} from '@threadplane/content/a2ui';
import {
  A2uiV1SurfaceComponent,
  type A2uiV1Catalogs,
} from './native-surface.component';
import { a2uiBasicCatalog } from './catalog/index';
import {
  a2uiConsoleLine,
  describeA2uiMessage,
  isA2uiLineComplete,
} from './message-report';

declare const ngDevMode: boolean;

// Inspection applies the message a second time, and very wide surfaces take seconds.
const inspectionLimit = 200_000;
let reportCount = 0;

/** Development only: says why a component's message was not drawn, on the console and in the record. */
function createMessageReporter() {
  const key = `a2ui-message-${++reportCount}`;
  // Only the last inspection is kept. It has no report when the source was too
  // large or inspection threw.
  let last:
    | {
        source: string;
        /** A complete line was refused, so appended text changes nothing. */
        rejected: boolean;
        report: ReturnType<typeof describeA2uiMessage> | undefined;
      }
    | undefined;

  function inspect(source: string, runtime: RuntimeOptions) {
    if (source.length > inspectionLimit) {
      console.warn(
        `[threadplane] A2UI message is too large to inspect in development (${source.length} characters).`
      );
      return undefined;
    }
    try {
      const result = describeA2uiMessage(source, runtime);
      for (const finding of result.findings)
        console[finding.severity === 'error' ? 'error' : 'warn'](
          a2uiConsoleLine(finding)
        );
      if (result.omitted)
        console.warn(
          `[threadplane] A2UI message: ${result.omitted} more ${
            result.omitted === 1 ? 'finding' : 'findings'
          } not shown.`
        );
      return result;
    } catch (error) {
      console.warn(
        `[threadplane] A2UI message could not be inspected: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return undefined;
    }
  }

  return {
    update(
      label: string,
      source: string,
      finished: boolean,
      runtime: RuntimeOptions
    ) {
      if (!finished) {
        ɵwriteA2uiMessageReport({
          key,
          label,
          status: 'streaming',
          findings: [],
          omitted: 0,
        });
        return;
      }
      // A message that only grows past a complete bad line is refused there again.
      if (
        !last ||
        !(
          source === last.source ||
          (last.rejected && source.startsWith(last.source))
        )
      ) {
        const report = inspect(source, runtime);
        const rejected = !!report?.findings.some(
          ({ severity, line }) =>
            severity === 'error' &&
            line !== undefined &&
            isA2uiLineComplete(source, line)
        );
        last = { source, rejected, report };
      }
      // Written again because streaming may have replaced the entry.
      if (last.report)
        ɵwriteA2uiMessageReport({
          key,
          label,
          status: 'checked',
          ...last.report,
        });
      else ɵremoveA2uiMessageReport(key);
    },
    dispose: () => ɵremoveA2uiMessageReport(key),
  };
}

/** Basic overrides, explicitly registered extension views and session options for Angular chat. */
export interface A2uiRendererOptions {
  readonly catalog?: ViewRegistry;
  readonly catalogs?: A2uiV1Catalogs;
  readonly runtime?: RuntimeOptions;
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
        if ('action' in frame) return this.submitAction()(frame);
      },
    };
  }
  constructor() {
    const reader = createA2uiMessageReader();
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => reader.dispose());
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
    // Written out in full so that a production build drops the reporter.
    if ((typeof ngDevMode === 'undefined' || ngDevMode) && isDevMode()) {
      const reporter = createMessageReporter();
      destroyRef.onDestroy(reporter.dispose);
      // Declared after the reader's effect, so `rejected` is about this source.
      effect(() => {
        const source = this.source();
        const finished = !this.streaming() || this.rejected();
        const label = `Message ${this.messageIndex() + 1}`;
        untracked(() =>
          reporter.update(label, source, finished, this.runtimeOptions())
        );
      });
    }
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
