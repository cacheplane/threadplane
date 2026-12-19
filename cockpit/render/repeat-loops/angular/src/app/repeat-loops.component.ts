import { Component, computed, input, OnDestroy, viewChild, ElementRef, effect } from '@angular/core';
import {
  RenderSpecComponent,
  RenderElementComponent,
  defineAngularRegistry,
  signalStateStore,
} from '@threadplane/angular/render';
import type { Spec } from '@json-render/core';
import { StreamingSimulator } from '../../../../shared/streaming-simulator';
import { StreamingTimelineComponent } from '../../../../shared/streaming-timeline.component';
import { ExampleSplitLayoutComponent } from '@threadplane/example-layouts';
import { REPEAT_LOOPS_SPECS } from './specs';
import { highlightJson } from '../../../../shared/json-highlight';
import { toDisplayText } from '../../../../shared/to-display-text';

// --- Inline view components registered in the demo registry ---

@Component({
  selector: 'demo-text',
  standalone: true,
  styles: `.t { margin: 0; font-size: 13px; line-height: 1.55; color: var(--ds-text-secondary, #c8c8c8); }`,
  template: `
    @if (displayContent()) {
      <p class="t">{{ displayContent() }}</p>
    } @else if (loading()) {
      <div class="sr-skeleton" style="height: 11px; width: 100%; margin: 3px 0;"></div>
      <div class="sr-skeleton" style="height: 11px; width: 66%; margin: 3px 0;"></div>
    }
  `,
})
class DemoTextComponent {
  readonly content = input<unknown>('');
  readonly displayContent = computed(() => toDisplayText(this.content()));
  readonly childKeys = input<string[]>([]);
  readonly spec = input<Spec | null>(null);
  readonly bindings = input<Record<string, string>>({});
  readonly emit = input<(event: string) => void>(() => {});
  readonly loading = input(false);
}

@Component({
  selector: 'demo-heading',
  standalone: true,
  imports: [RenderElementComponent],
  styles: `.h { margin: 0 0 0.5rem; font-size: 1.05rem; font-weight: 700; color: var(--ds-text-primary, #f5f5f5); }`,
  template: `
    @if (displayContent()) {
      <h2 class="h">{{ displayContent() }}</h2>
    } @else if (loading()) {
      <div class="sr-skeleton" style="height: 18px; width: 12rem; margin-bottom: 0.5rem;"></div>
    }
    @for (key of childKeys(); track key) {
      <render-element [elementKey]="key" [spec]="spec()!" />
    }
  `,
})
class DemoHeadingComponent {
  readonly content = input<unknown>('');
  readonly displayContent = computed(() => toDisplayText(this.content()));
  readonly childKeys = input<string[]>([]);
  readonly spec = input<Spec | null>(null);
  readonly bindings = input<Record<string, string>>({});
  readonly emit = input<(event: string) => void>(() => {});
  readonly loading = input(false);
}

@Component({
  selector: 'demo-card',
  standalone: true,
  imports: [RenderElementComponent],
  styles: `
    .card {
      margin-bottom: 0.75rem;
      padding: 16px;
      background: var(--ds-surface, #1c1c1c);
      border: 1px solid var(--ds-border, #2d2d2d);
      border-radius: var(--ds-radius-lg, 14px);
    }
    .card__title {
      margin: 0 0 0.625rem;
      font-size: 13px;
      font-weight: 600;
      color: var(--ds-text-primary, #f5f5f5);
    }
  `,
  template: `
    <div class="card">
      @if (title()) {
        <div class="card__title">{{ title() }}</div>
      } @else if (loading()) {
        <div class="sr-skeleton" style="height: 14px; width: 8rem; margin-bottom: 0.625rem;"></div>
      }
      @if (childKeys().length) {
        @for (key of childKeys(); track key) {
          <render-element [elementKey]="key" [spec]="spec()!" />
        }
      } @else if (loading()) {
        <div class="sr-skeleton" style="height: 11px; width: 100%; margin: 4px 0;"></div>
        <div class="sr-skeleton" style="height: 11px; width: 75%; margin: 4px 0;"></div>
      }
    </div>
  `,
})
class DemoCardComponent {
  readonly title = input('');
  readonly childKeys = input<string[]>([]);
  readonly spec = input<Spec | null>(null);
  readonly bindings = input<Record<string, string>>({});
  readonly emit = input<(event: string) => void>(() => {});
  readonly loading = input(false);
}

@Component({
  selector: 'app-repeat-loops',
  standalone: true,
  imports: [RenderSpecComponent, StreamingTimelineComponent, ExampleSplitLayoutComponent],
  styleUrl: '../../../../shared/render-inspector.css',
  styles: `
    .controls {
      margin-top: 1rem;
      padding: 1rem;
      border-top: 1px solid var(--ds-border, #2d2d2d);
      background: var(--ds-surface, #1c1c1c);
    }
    .controls .cap { margin-bottom: 0.75rem; }
    .control-row { display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.6rem; }
    .control-row:last-child { margin-bottom: 0; }
    .control-label {
      font-size: 12px;
      color: var(--ds-text-secondary, #c8c8c8);
      min-width: 3rem;
    }
    .control-check {
      width: 15px; height: 15px;
      accent-color: var(--ds-accent);
      cursor: pointer;
    }
    .control-input,
    .control-select {
      flex: 1;
      min-width: 0;
      padding: 5px 8px;
      font-size: 12px;
      color: var(--ds-text-primary, #f5f5f5);
      background: var(--ds-surface-dim, #0a0a0a);
      border: 1px solid var(--ds-border, #2d2d2d);
      border-radius: var(--ds-radius-sm, 6px);
    }
    .control-input:focus,
    .control-select:focus {
      outline: none;
      border-color: var(--ds-accent);
      box-shadow: 0 0 0 3px var(--ds-accent-glow);
    }
    .control-btn {
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 600;
      color: var(--ds-text-inverted);
      background: var(--ds-accent);
      border: 0;
      border-radius: var(--ds-radius-sm, 6px);
      cursor: pointer;
      transition: box-shadow 0.15s ease, transform 0.1s ease;
    }
    .control-btn:hover { background: var(--ds-accent-hover); }
    .control-btn:active { transform: scale(0.97); }
    .control-hint {
      margin-top: 0.5rem;
      font-size: 10.5px;
      line-height: 1.5;
      color: var(--ds-text-muted, #a0a0a0);
    }
    .list-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 4px;
      padding: 5px 10px;
      font-size: 12px;
      color: var(--ds-text-secondary, #c8c8c8);
      background: var(--ds-surface-dim, #0a0a0a);
      border: 1px solid var(--ds-border, #2d2d2d);
      border-radius: var(--ds-radius-sm, 6px);
    }
    .list-row__remove {
      padding: 0 4px;
      font-size: 13px;
      line-height: 1;
      color: var(--ds-text-muted, #a0a0a0);
      background: none;
      border: 0;
      cursor: pointer;
      transition: color 0.12s ease;
    }
    .list-row__remove:hover { color: #ef4444; }
  `,
  template: `
    <example-split-layout example="render/repeat-loops"
      title="Repeat Loops"
      description="Add, remove and reorder local items. Each row keeps its identity when the list changes. Playback controls keep your edits."
    >
      <!-- Spec picker + streaming status -->
      <div header class="bar">
        <span class="bar__lbl">Spec</span>
        <div class="tabs">
          @for (spec of specs; track spec.label; let i = $index) {
            <button type="button" class="tab" [class.tab--on]="i === activeIndex" (click)="selectSpec(i)">
              {{ spec.label }}
            </button>
          }
        </div>
        <span class="status">
          <span class="status__dot" [class.status__dot--live]="simulator.playing()"></span>
          {{ statusLabel() }}
        </span>
      </div>

      <!-- Left: live render output -->
      <!-- #region render-surface -->
      <div primary>
        <div class="cap">Live Render Output</div>
        @if (simulator.spec(); as renderedSpec) {
          <render-spec [spec]="renderedSpec" [registry]="registry" [store]="store" [loading]="simulator.playing()" />
        } @else {
          <div class="placeholder">Press play to start streaming…</div>
        }
      </div>
      <!-- #endregion -->

      <!-- Streaming JSON -->
      <div secondary>
        <div class="json-pane">
          <div class="cap">Streaming JSON</div>
          <pre class="json" #jsonScroll>@for (tok of jsonTokens(); track $index) {<span [class]="'j-' + tok.kind">{{ tok.text }}</span>}<span class="json__cursor"></span></pre>
          <div class="json__foot">
            <span class="state" [class.state--idle]="!simulator.playing()">{{ streamStateLabel() }}</span>
            <span class="pct">{{ percent() }}%</span>
          </div>
        </div>
      </div>

      <!-- #region list-controls -->
      <div primary class="controls">
        <div class="cap">List Controls</div>
        <button class="control-btn" type="button" style="width:100%" (click)="addItem()">+ Add Item</button>
        <div style="margin-top:0.6rem">
          @for (item of getItems(); track $index) {
            <div class="list-row"><span>{{ item.label }}</span><button class="list-row__remove" type="button" (click)="removeItem($index)">×</button></div>
          }
        </div>
        <p class="control-hint">Mutates the <code>/items</code> array in the state store.</p>
      </div>
      <!-- #endregion -->

      <!-- Transport -->
      <streaming-timeline footer [simulator]="simulator" />
    </example-split-layout>
  `,
})
export class RepeatLoopsComponent implements OnDestroy {
  protected readonly specs = REPEAT_LOOPS_SPECS;
  protected activeIndex = 0;

  protected readonly simulator = new StreamingSimulator(this.specs[0].json);

  protected readonly jsonTokens = computed(() => highlightJson(this.simulator.rawJson()));

  private readonly jsonScroll = viewChild<ElementRef<HTMLElement>>('jsonScroll');

  constructor() {
    effect(() => {
      this.simulator.rawJson();
      const el = this.jsonScroll()?.nativeElement;
      if (el) {
        requestAnimationFrame(() => {
          el.scrollTop = el.scrollHeight;
        });
      }
    });
  }

  // #region registry-and-store
  protected readonly registry = defineAngularRegistry({
    Text: DemoTextComponent,
    Heading: DemoHeadingComponent,
    Card: DemoCardComponent,
  });

  protected readonly store = signalStateStore({
    items: [{ label: 'Alpha' }, { label: 'Beta' }, { label: 'Gamma' }],
  });
  // #endregion

  // #region list-state
  private counter = 0;

  protected getItems(): { label: string }[] {
    return (this.store.get('/items') as { label: string }[]) ?? [];
  }

  protected addItem(): void {
    this.counter++;
    const items = this.getItems();
    this.store.set('/items', [...items, { label: `Item ${this.counter}` }]);
  }

  protected removeItem(index: number): void {
    const items = this.getItems();
    this.store.set('/items', items.filter((_: { label: string }, i: number) => i !== index));
  }
  // #endregion

  protected percent(): number {
    return Math.round(this.simulator.progress() * 100);
  }

  protected statusLabel(): string {
    if (this.simulator.playing()) return 'Streaming';
    return this.simulator.position() >= this.simulator.total() ? 'Complete' : 'Paused';
  }

  protected streamStateLabel(): string {
    if (this.simulator.playing()) return 'Streaming…';
    return this.simulator.position() >= this.simulator.total() ? 'Complete' : 'Paused';
  }

  protected selectSpec(index: number): void {
    this.activeIndex = index;
    this.simulator.setSource(this.specs[index].json);
    this.simulator.play();
  }

  ngOnDestroy(): void {
    this.simulator.destroy();
  }
}
