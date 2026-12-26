import {
  ChangeDetectionStrategy, Component, computed, CSP_NONCE, effect, ElementRef, inject, input, model, output, signal, viewChild,
  type Signal,
} from '@angular/core';
import type { AgentDecision } from '@threadplane/core';
import {
  ɵa2uiMessageReports,
  type ɵA2uiMessageReport,
} from '@threadplane/angular/chat/shared';
import type { DebugAgent, DebugAgentWithHistory, DockPosition } from './debug-agent';
import { ensureChatDebugRootStyles } from './chat-debug-root-styles';
import { TimelineInspectorComponent } from './inspectors/timeline-inspector.component';
import { StateInspectorComponent } from './inspectors/state-inspector.component';
import { DecisionsInspectorComponent } from './inspectors/decisions-inspector.component';
import { A2uiInspectorComponent } from './inspectors/a2ui-inspector.component';

interface TabEntry {
  readonly id: string;
  readonly label: string;
  readonly kind:
    | 'builtin-timeline'
    | 'builtin-state'
    | 'builtin-decisions'
    | 'builtin-a2ui';
}

function hasHistory(
  agent: DebugAgent | DebugAgentWithHistory
): agent is DebugAgentWithHistory {
  // The timeline is offered to an agent that reports checkpoints: its
  // `checkpoints()` is a list, empty until the first history is read. On an
  // agent that keeps no checkpoint state it is undefined, and the tab is not
  // shown.
  const checkpoints = (agent as DebugAgentWithHistory).checkpoints;
  return typeof checkpoints === 'function' && checkpoints() !== undefined;
}

@Component({
  selector: 'chat-debug-panel',
  standalone: true,
  imports: [TimelineInspectorComponent, StateInspectorComponent, DecisionsInspectorComponent, A2uiInspectorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
      :host { display: contents; }
      /* ── Docked panel ─────────────────────────────────────────────── */
      .panel {
        --tplane-chat-focus-ring: var(--tplane-chat-debug-accent);
        box-sizing: border-box;
        pointer-events: auto;
        max-width: calc(100vw - var(--tplane-chat-sidebar-claim-right, 0px));
        position: fixed;
        background: var(--tplane-chat-debug-bg);
        color: var(--tplane-chat-debug-text);
        border: 1px solid var(--tplane-chat-debug-border);
        overflow: clip;
        z-index: var(--tplane-chat-z-debug-panel, 991);
        container-type: inline-size;
        box-shadow: var(--tplane-chat-debug-shadow-panel);
        animation: chat-debug-panel-enter 120ms ease;
      }
      .panel--right {
        top: var(--debug-top, 0px);
        height: var(--debug-height, 100dvh);
        right: var(--tplane-chat-sidebar-claim-right, 0);
        width: min(var(--panel-size, var(--tplane-chat-debug-panel-size-w, 420px)), 50vw);
        border-right: 0;
        border-top-left-radius: var(--tplane-chat-debug-radius-panel);
        border-bottom-left-radius: var(--tplane-chat-debug-radius-panel);
        transform-origin: bottom right;
        transition: right var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
      }
      .panel--left {
        top: var(--debug-top, 0px);
        height: var(--debug-height, 100dvh);
        left: 0;
        width: min(var(--panel-size, var(--tplane-chat-debug-panel-size-w, 420px)), 50vw);
        border-left: 0;
        border-top-right-radius: var(--tplane-chat-debug-radius-panel);
        border-bottom-right-radius: var(--tplane-chat-debug-radius-panel);
        transform-origin: bottom left;
      }
      .panel--bottom {
        left: 0;
        right: var(--tplane-chat-sidebar-claim-right, 0);
        bottom: calc(100dvh - var(--debug-height, 100dvh) - var(--debug-top, 0px));
        height: min(var(--panel-size, var(--tplane-chat-debug-panel-size-h, 40vh)), calc(var(--debug-height, 100dvh) * 0.6));
        border-bottom: 0;
        border-top-left-radius: var(--tplane-chat-debug-radius-panel);
        border-top-right-radius: var(--tplane-chat-debug-radius-panel);
        transform-origin: bottom right;
        transition: right var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
      }
      /* A full-width sidebar leaves no room beside it for a bottom dock. */
      @media (max-width: 767px) {
        :host-context([data-threadplane-chat-sidebar="open"]) .panel--bottom {
          display: none;
        }
      }
      @keyframes chat-debug-panel-enter {
        from {
          opacity: 0;
          transform: scale(0.96);
        }
        to {
          opacity: 1;
          transform: scale(1);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .panel { animation: none; transition: none; }
      }
      /* The resize handle stays fixed when a short bottom dock needs to scroll. */
      .panel__scroll {
        height: 100%;
        display: flex;
        flex-direction: column;
        overflow: auto;
        overscroll-behavior: contain;
      }
      .panel__header {
        flex: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 6px;
        padding: 10px 12px;
        border-bottom: 1px solid var(--tplane-chat-debug-border);
        min-height: 44px;
        box-sizing: border-box;
      }
      .panel__title {
        margin: 0;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: -0.01em;
        color: var(--tplane-chat-debug-text);
      }
      .panel__actions {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .panel__dock-group {
        display: inline-flex;
        gap: 0;
        padding: 2px;
        background: var(--tplane-chat-debug-bg-deep);
        border: 1px solid var(--tplane-chat-debug-border);
        border-radius: var(--tplane-chat-radius-card);
      }
      .panel__dock-btn {
        appearance: none;
        background: transparent;
        border: 0;
        border-radius: var(--tplane-chat-radius-sm);
        width: 30px;
        height: 28px;
        padding: 0;
        color: var(--tplane-chat-debug-text-subtle);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
      }
      .panel__dock-btn:hover {
        color: var(--tplane-chat-debug-text);
      }
      .panel__dock-btn.is-active {
        background: var(--tplane-chat-debug-border);
        color: var(--tplane-chat-debug-text);
      }
      .panel__dock-btn svg {
        display: block;
      }

      .panel__close {
        appearance: none;
        background: transparent;
        border: 0;
        border-radius: var(--tplane-chat-radius-card);
        width: 32px;
        height: 32px;
        margin-left: 4px;
        color: var(--tplane-chat-debug-text-subtle);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
      }
      .panel__dock-btn:focus-visible, .panel__close:focus-visible,
      .panel__tab:focus-visible, .panel__body:focus-visible {
        outline: 2px solid var(--tplane-chat-focus-ring);
        outline-offset: -2px;
      }
      @media (pointer: coarse) {
        .panel__actions { flex-wrap: wrap; }
        .panel__dock-btn, .panel__close { width: 44px; height: 44px; }
        .panel__tab { min-height: 44px; }
      }
      @container (max-width: 300px) {
        .panel__header {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 4px;
          padding: 8px;
        }
        .panel__actions { display: contents; }
        .panel__close { grid-area: 1 / 2; margin: 0; }
        .panel__dock-group { grid-column: 1 / -1; }
        .panel__dock-btn { flex: 1; }
      }
      .panel__close:hover {
        background: var(--tplane-chat-debug-surface);
        color: var(--tplane-chat-debug-text);
      }

      .panel__controls {
        border-bottom: 1px solid var(--tplane-chat-debug-border);
        overflow-y: auto;
        max-height: 50%;
        background: var(--tplane-chat-debug-bg);
      }
      .panel__controls:empty {
        display: none;
      }

      .panel__tabs {
        flex: none;
        display: flex;
        overflow-x: auto;
        gap: 4px;
        border-bottom: 1px solid var(--tplane-chat-debug-border);
        padding: 0 12px;
        background: var(--tplane-chat-debug-bg);
      }
      .panel__tab {
        flex: none;
        white-space: nowrap;
        appearance: none;
        background: transparent;
        border: 0;
        border-bottom: 2px solid transparent;
        padding: 10px 8px;
        font: inherit;
        font-size: 13px;
        font-weight: 500;
        color: var(--tplane-chat-debug-text-muted);
        cursor: pointer;
        transition: color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), border-color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
        margin-bottom: -1px;
      }
      .panel__tab:hover {
        color: var(--tplane-chat-debug-text);
      }
      .panel__tab.is-active {
        color: var(--tplane-chat-debug-text);
        border-bottom-color: var(--tplane-chat-debug-accent);
      }

      .panel__resize {
        position: absolute;
        touch-action: none;
        z-index: 1;
        inset: 0 auto 0 0;
        width: 10px;
        cursor: ew-resize;
      }
      .panel--left .panel__resize { left: auto; right: 0; }
      .panel--bottom .panel__resize {
        inset: 0 0 auto;
        width: auto;
        height: 10px;
        cursor: ns-resize;
      }
      .panel__resize::before {
        content: '';
        position: absolute;
        inset: 50% auto auto 50%;
        transform: translate(-50%, -50%);
        width: 3px;
        height: 32px;
        border-radius: var(--tplane-chat-debug-radius-pill);
        background: currentColor;
        opacity: 0.25;
      }
      .panel--bottom .panel__resize::before { width: 32px; height: 3px; }
      .panel__resize:hover::before, .panel__resize:focus-visible::before { opacity: 0.8; }
      .panel__resize:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: -2px; }
      .panel__body {
        flex: 1 0 136px;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        background: var(--tplane-chat-debug-bg);
      }
  `],
  template: `
    <div
      #panel
      class="panel"
      [style.--panel-size]="requestedSize()"
      [class.panel--right]="dockState() === 'right'"
      [class.panel--bottom]="dockState() === 'bottom'"
      [class.panel--left]="dockState() === 'left'"
      role="region"
      aria-label="Chat devtools"
    >
      <div
        class="panel__resize"
        role="separator"
        tabindex="0"
        aria-label="Resize chat devtools"
        [attr.aria-orientation]="dockState() === 'bottom' ? 'horizontal' : 'vertical'"
        [attr.aria-valuenow]="sizePercent()"
        (pointerdown)="startResize($event)"
        (pointermove)="moveResize($event)"
        (keydown)="resizeKey($event)"
      ></div>
      <div class="panel__scroll">
        <div class="panel__header">
          <h3 class="panel__title">Chat Devtools</h3>
          <div class="panel__actions">
            <div
              class="panel__dock-group"
              role="group"
              aria-label="Dock position"
            >
              <button
                type="button"
                class="panel__dock-btn"
                [class.is-active]="dockState() === 'left'"
                [attr.aria-pressed]="dockState() === 'left'"
                (click)="dockRequested.emit('left')"
                aria-label="Dock left"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <rect x="1.5" y="2.5" width="11" height="9" rx="1.2" />
                  <line x1="5.5" y1="2.5" x2="5.5" y2="11.5" />
                </svg>
              </button>
              <button
                type="button"
                class="panel__dock-btn"
                [class.is-active]="dockState() === 'bottom'"
                [attr.aria-pressed]="dockState() === 'bottom'"
                (click)="dockRequested.emit('bottom')"
                aria-label="Dock bottom"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <rect x="1.5" y="2.5" width="11" height="9" rx="1.2" />
                  <line x1="1.5" y1="8.5" x2="12.5" y2="8.5" />
                </svg>
              </button>
              <button
                type="button"
                class="panel__dock-btn"
                [class.is-active]="dockState() === 'right'"
                [attr.aria-pressed]="dockState() === 'right'"
                (click)="dockRequested.emit('right')"
                aria-label="Dock right"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <rect x="1.5" y="2.5" width="11" height="9" rx="1.2" />
                  <line x1="8.5" y1="2.5" x2="8.5" y2="11.5" />
                </svg>
              </button>
            </div>
            <button
              type="button"
              class="panel__close"
              (click)="closed.emit()"
              aria-label="Close"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <line x1="3" y1="3" x2="11" y2="11" />
                <line x1="11" y1="3" x2="3" y2="11" />
              </svg>
            </button>
          </div>
        </div>

        @if (tabs().length > 1) {
        <div class="panel__tabs" role="tablist" aria-label="Debug views">
          @for (tab of tabs(); track tab.id) {
          <button
            type="button"
            role="tab"
            class="panel__tab"
            [id]="prefix + tab.id"
            [attr.aria-controls]="prefix + 'content'"
            [tabIndex]="tab.id === activeTab().id ? 0 : -1"
            (keydown)="moveTab($event, $index)"
            [class.is-active]="tab.id === activeTab().id"
            [attr.aria-selected]="tab.id === activeTab().id"
            (click)="activeTabId.set(tab.id)"
          >
            {{ tab.label }}
          </button>
          }
        </div>
        }

        <div
          class="panel__body"
          [id]="prefix + 'content'"
          [attr.role]="tabs().length > 1 ? 'tabpanel' : null"
          [attr.aria-labelledby]="tabs().length > 1 ? prefix + activeTab().id : null"
          tabindex="0"
        >
          @switch (activeTab().kind) {
            @case ('builtin-timeline') {
              @if (historyAgent(); as history) {
                <chat-debug-timeline-inspector
                  [agent]="history"
                  (replayRequested)="replayRequested.emit($event)"
                  (forkRequested)="forkRequested.emit($event)"
                />
              }
            }
            @case ('builtin-state') {
              <chat-debug-state-tab [agent]="agent()" />
            }
            @case ('builtin-decisions') {
              @if (decisionRecords(); as records) {
                <chat-debug-decisions-tab [decisions]="records" />
              }
            }
            @case ('builtin-a2ui') {
              <chat-debug-a2ui-tab [reports]="a2uiReports()" />
            }
          }
        </div>
      </div>
    </div>
  `,
})
export class ChatDebugPanelComponent {
  private static nextId = 0;
  protected readonly prefix = 'chat-debug-' + ++ChatDebugPanelComponent.nextId + '-';

  protected moveTab(event: KeyboardEvent, index: number): void {
    const tabs = this.tabs();
    let next: number;
    switch (event.key) {
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      case 'ArrowUp':
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
      case 'ArrowDown':
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      default: return;
    }
    event.preventDefault();
    this.activeTabId.set(tabs[next].id);
    this.panel()?.nativeElement.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  readonly agent = input.required<DebugAgent | DebugAgentWithHistory>();
  readonly dockState = input.required<DockPosition>();
  readonly activeTabId = model.required<string>();
  readonly width = model<number>();
  readonly height = model<number>();
  readonly dockRequested = output<DockPosition>();
  readonly closed = output<void>();
  readonly replayRequested = output<string>();
  readonly forkRequested = output<string>();

  protected readonly historyAgent = computed(() => {
    const agent = this.agent();
    return hasHistory(agent) ? agent : null;
  });
  // The return type is written out: an inferred one is emitted in the built
  // types as an import from the build folder, which no consumer can resolve.
  protected readonly decisionRecords = computed((): readonly AgentDecision[] | undefined => {
    // The Decisions tab is offered to an agent whose `decisions()` is a list.
    const decisions = this.agent().decisions;
    return typeof decisions === 'function' ? decisions() : undefined;
  });

  // Written out for the same reason as above.
  protected readonly a2uiReports: Signal<readonly ɵA2uiMessageReport[]> =
    ɵa2uiMessageReports;
  /** The A2UI tab's label, or nothing while no message has reported. */
  private readonly a2uiLabel = computed(() => {
    const reports = this.a2uiReports();
    if (reports.length === 0) return undefined;
    const failed = reports.filter((report) =>
      report.findings.some((finding) => finding.severity === 'error')
    ).length;
    return failed > 0 ? `A2UI · ${failed}` : 'A2UI';
  });

  protected readonly tabs = computed((): TabEntry[] => {
    const a2ui = this.a2uiLabel();
    return [
      ...(this.historyAgent()
        ? [
            {
              id: 'timeline',
              label: 'Timeline',
              kind: 'builtin-timeline',
            } satisfies TabEntry,
          ]
        : []),
      { id: 'state', label: 'State', kind: 'builtin-state' },
      ...(this.decisionRecords() !== undefined
        ? [
            {
              id: 'decisions',
              label: 'Decisions',
              kind: 'builtin-decisions',
            } satisfies TabEntry,
          ]
        : []),
      ...(a2ui !== undefined
        ? [{ id: 'a2ui', label: a2ui, kind: 'builtin-a2ui' } satisfies TabEntry]
        : []),
    ];
  });

  /**
   * The tab shown: the chosen one while it exists, otherwise the first. The
   * choice itself is kept, so the timeline, which is the default, is shown as
   * soon as the agent's history loads and its tab appears.
   */
  protected readonly activeTab = computed(() => {
    const tabs = this.tabs();
    return tabs.find((t) => t.id === this.activeTabId()) ?? tabs[0];
  });

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  protected readonly requestedSize = computed(() => {
    const size = this.dockState() === 'bottom' ? this.height() : this.width();
    return size === undefined ? null : size + 'px';
  });
  protected readonly sizePercent = signal(0);
  private dragOffset = 0;

  private distance(event: PointerEvent): number {
    const rect = this.panel()?.nativeElement.getBoundingClientRect();
    if (!rect) return 0;
    switch (this.dockState()) {
      case 'bottom': return rect.bottom - event.clientY;
      case 'right': return rect.right - event.clientX;
      case 'left': return event.clientX - rect.left;
    }
  }

  protected startResize(event: PointerEvent): void {
    if (event.button !== 0) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.dragOffset = this.currentSize() - this.distance(event);
  }

  protected moveResize(event: PointerEvent): void {
    if ((event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) {
      this.resize(this.distance(event) + this.dragOffset);
    }
  }

  protected resizeKey(event: KeyboardEvent): void {
    const dock = this.dockState();
    const keys = dock === 'bottom' ? ['ArrowDown', 'ArrowUp']
      : dock === 'left' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    this.resize(this.currentSize() + (event.key === keys[0] ? -16 : 16));
  }

  private currentSize(): number {
    const panel = this.panel()?.nativeElement;
    if (!panel) return 0;
    return this.dockState() === 'bottom' ? panel.offsetHeight : panel.offsetWidth;
  }

  private resize(size: number): void {
    if (this.dockState() === 'bottom') {
      this.height.set(Math.min(window.innerHeight * 0.6, Math.max(160, size)));
    } else {
      this.width.set(Math.min(window.innerWidth * 0.5, Math.max(300, size)));
    }
  }

  constructor() {
    // Inject chat lib root CSS custom properties so the theme-attribute
    // mappings + edge-claim primitive are in the document, even when
    // chat-debug is mounted without a sibling chat composition.
    ensureChatDebugRootStyles(inject(CSP_NONCE));

    // Publish the actual border box, including CSS overrides and viewport caps.
    effect((onCleanup) => {
      const panel = this.panel()?.nativeElement;
      if (!panel) return;
      const html = panel.ownerDocument.documentElement;
      const viewport = panel.ownerDocument.defaultView?.visualViewport;
      const updateViewport = () => {
        if (!viewport || viewport.scale !== 1) return;
        panel.style.setProperty('--debug-height', viewport.height + 'px');
        panel.style.setProperty('--debug-top', viewport.offsetTop + 'px');
      };
      updateViewport();
      viewport?.addEventListener('resize', updateViewport);
      viewport?.addEventListener('scroll', updateViewport);
      const dock = this.dockState();
      const edge = '--tplane-chat-debug-claim-' + dock;
      const occupy = '--tplane-chat-occupy-' + dock;
      html.dataset['threadplaneChatDebug'] = dock;
      const measure = () => {
        const size = dock === 'bottom' ? panel.offsetHeight : panel.offsetWidth;
        const extent = dock === 'bottom' ? window.innerHeight : window.innerWidth;
        this.sizePercent.set(Math.round(100 * size / extent));
        html.style.setProperty(edge, size + 'px');
        html.style.setProperty(occupy, size + 'px');
      };
      measure();
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
      observer?.observe(panel, { box: 'border-box' });
      window.addEventListener('resize', measure);
      onCleanup(() => {
        window.removeEventListener('resize', measure);
        observer?.disconnect();
        viewport?.removeEventListener('resize', updateViewport);
        viewport?.removeEventListener('scroll', updateViewport);
        html.style.removeProperty(edge);
        html.style.removeProperty(occupy);
        delete html.dataset['threadplaneChatDebug'];
      });
    });
  }
}
