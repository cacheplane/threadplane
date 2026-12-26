import { Component, ChangeDetectionStrategy, DestroyRef, inject, input, computed, signal } from '@angular/core';
import type { DebugAgent, DebugAgentWithHistory } from '../debug-agent';
import { DebugStateInspectorComponent } from '../debug-state-inspector.component';

@Component({
  selector: 'chat-debug-state-tab',
  standalone: true,
  imports: [DebugStateInspectorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
    :host { display: flex; flex-direction: column; height: 100%; background: var(--tplane-chat-debug-bg); }
    .state__header {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      align-items: center;
      justify-content: space-between;
      padding: 10px 16px;
      border-bottom: 1px solid var(--tplane-chat-debug-border);
      background: var(--tplane-chat-debug-bg);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--tplane-chat-debug-text-subtle);
    }
    .state__copy {
      min-height: 24px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: var(--tplane-chat-debug-bg-deep);
      border: 1px solid var(--tplane-chat-debug-border);
      border-radius: var(--tplane-chat-radius-card);
      padding: 3px 8px;
      font: inherit;
      font-size: 11px;
      letter-spacing: 0;
      text-transform: none;
      color: var(--tplane-chat-debug-text-muted);
      cursor: pointer;
      transition: color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), border-color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
    }
    .state__copy:hover {
      color: var(--tplane-chat-debug-text);
      border-color: var(--tplane-chat-debug-border-strong);
    }
    .state__copy.is-copied {
      color: var(--tplane-chat-debug-success);
      border-color: var(--tplane-chat-debug-success);
    }
    .state__copy svg { display: block; }
    @media (pointer: coarse) {
      .state__copy { min-height: 44px; }
    }
    .state__body {
      flex: 1;
      overflow-y: auto;
      padding: 12px 16px;
      color: var(--tplane-chat-debug-text);
    }
    `,
  ],
  template: `
    <div class="state__header">
      <span>Current state</span>
      <button type="button" class="state__copy" aria-live="polite" [class.is-copied]="copyStatus() === 'Copied'" (click)="copy()">
        @if (copyStatus() === 'Copied') {
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6L5 8.5L9.5 3.5"/></svg>
          <span>Copied</span>
        } @else {
          <svg width="11" height="11" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="8" height="8" rx="1.2"/><path d="M2 9V2.5C2 2.22 2.22 2 2.5 2H9"/></svg>
          <span>{{ copyStatus() }}</span>
        }
      </button>
    </div>
    <div class="state__body">
      <chat-debug-state-inspector [state]="state()" />
    </div>
  `,
})
export class StateInspectorComponent {
  readonly agent = input.required<DebugAgent | DebugAgentWithHistory>();

  readonly state = computed((): Record<string, unknown> => {
    const state = this.agent().state();
    return state !== null && typeof state === 'object' && !Array.isArray(state)
      ? (state as Record<string, unknown>)
      : {};
  });

  protected readonly copyStatus = signal('Copy');
  private readonly destroyRef = inject(DestroyRef);
  private resetTimer?: ReturnType<typeof setTimeout>;
  private request = 0;

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.resetTimer));
  }

  async copy(): Promise<void> {
    const current = ++this.request;
    clearTimeout(this.resetTimer);
    this.copyStatus.set('Copying…');
    let result: string;
    try {
      await navigator.clipboard.writeText(JSON.stringify(this.state(), null, 2));
      result = 'Copied';
    } catch {
      result = 'Copy failed';
    }
    if (current !== this.request || this.destroyRef.destroyed) return;
    this.copyStatus.set(result);
    this.resetTimer = setTimeout(() => this.copyStatus.set('Copy'), 1500);
  }
}
