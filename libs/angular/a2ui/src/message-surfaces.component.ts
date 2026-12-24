import { isPlatformBrowser } from '@angular/common';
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
  isDevMode,
  PLATFORM_ID,
  signal,
  untracked,
} from '@angular/core';
import type { ChatA2uiRenderer } from '@threadplane/angular/chat';
import type { RenderEvent, ViewRegistry } from '@threadplane/angular/render';
import type { RuntimeOptions, A2uiActionMessage } from '@threadplane/a2ui';
import {
  ɵa2uiMessageReports,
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
const componentLimit = 500;
let reportCount = 0;

/** Whether the chat's reader keeps its session from one to the other. It compares them the same way. */
function sameRuntime(a: RuntimeOptions, b: RuntimeOptions): boolean {
  return (Object.keys({ ...a, ...b }) as (keyof RuntimeOptions)[]).every(
    (key) => key === 'send' || Object.is(a[key], b[key])
  );
}

/** Development only: says why a component's message was not drawn, on the console and in the record. */
function createMessageReporter() {
  const key = `a2ui-message-${++reportCount}`;
  // Only the last inspection is kept. It has no report when inspection threw.
  let last:
    | {
        source: string;
        runtime: RuntimeOptions;
        /** A complete line was refused, so appended text changes nothing. */
        rejected: boolean;
        report: ReturnType<typeof describeA2uiMessage> | undefined;
        /** Its console lines, as one string. */
        printed: string;
      }
    | undefined;
  /** The last source with too many components. Text that extends it has too many as well. */
  let tooLarge: string | undefined;

  function inspect(source: string, runtime: RuntimeOptions) {
    const lines: ['error' | 'warn', string][] = [];
    let report: ReturnType<typeof describeA2uiMessage> | undefined;
    try {
      report = describeA2uiMessage(source, runtime);
      for (const finding of report.findings)
        lines.push([
          finding.severity === 'error' ? 'error' : 'warn',
          a2uiConsoleLine(finding),
        ]);
      if (report.omitted)
        lines.push([
          'warn',
          `[threadplane] A2UI message: ${report.omitted} more ${
            report.omitted === 1 ? 'finding' : 'findings'
          } not shown.`,
        ]);
    } catch (error) {
      lines.push([
        'warn',
        `[threadplane] A2UI message could not be inspected: ${
          error instanceof Error ? error.message : String(error)
        }`,
      ]);
    }
    return { report, lines };
  }

  return {
    update(
      label: string,
      source: string,
      finished: boolean,
      runtime: RuntimeOptions
    ) {
      if (tooLarge !== undefined && source.startsWith(tooLarge)) {
        ɵremoveA2uiMessageReport(key);
        return;
      }
      if (!finished) {
        const entry = ɵa2uiMessageReports().find(
          (report) => report.key === key
        );
        if (entry?.status !== 'streaming' || entry.label !== label)
          ɵwriteA2uiMessageReport({
            key,
            label,
            status: 'streaming',
            findings: [],
            omitted: 0,
          });
        return;
      }
      const previous = last;
      // A message that only grows past a complete bad line is refused there again.
      const changed =
        !previous ||
        !(
          source === previous.source ||
          (previous.rejected && source.startsWith(previous.source))
        );
      // New options start a new session in the chat, which may read the message differently.
      if (changed || !sameRuntime(previous.runtime, runtime)) {
        const components = source.split('"component"').length - 1;
        if (components > componentLimit) {
          console.warn(
            `[threadplane] A2UI message is too large to inspect in development (${components} components).`
          );
          tooLarge = source;
          last = undefined;
          ɵremoveA2uiMessageReport(key);
          return;
        }
        const { report, lines } = inspect(source, runtime);
        const printed = JSON.stringify(lines);
        if (changed || printed !== previous.printed)
          for (const [level, line] of lines) console[level](line);
        const rejected = !!report?.findings.some(
          ({ severity, line }) =>
            severity === 'error' &&
            line !== undefined &&
            isA2uiLineComplete(source, line)
        );
        last = { source, runtime, rejected, report, printed };
      }
      if (!last?.report) {
        ɵremoveA2uiMessageReport(key);
        return;
      }
      // Written again if streaming replaced the entry or the message moved, and
      // otherwise left alone, so that the record's readers hear nothing.
      const entry = ɵa2uiMessageReports().find((report) => report.key === key);
      if (
        entry?.status !== 'checked' ||
        entry.label !== label ||
        entry.findings !== last.report.findings
      )
        ɵwriteA2uiMessageReport({
          key,
          label,
          status: 'checked',
          ...last.report,
        });
    },
    dispose: () => ɵremoveA2uiMessageReport(key),
  };
}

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
    if (
      (typeof ngDevMode === 'undefined' || ngDevMode) &&
      isDevMode() &&
      isPlatformBrowser(inject(PLATFORM_ID))
    ) {
      const reporter = createMessageReporter();
      destroyRef.onDestroy(reporter.dispose);
      // Declared after the reader's effect, so `rejected` is about this source.
      effect(() => {
        const source = this.source();
        const finished = !this.streaming() || this.rejected();
        const label = `Message ${this.messageIndex() + 1}`;
        const runtime = this.runtimeOptions();
        untracked(() => reporter.update(label, source, finished, runtime));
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
