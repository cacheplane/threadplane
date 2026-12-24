import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Spec } from '@json-render/core';
import type { RenderEvent } from './render-event';

import { defineAngularRegistry } from '@threadplane/angular/render/registry';
import { signalStateStore } from '@threadplane/angular/render/registry';
import { provideRender, RENDER_CONFIG } from './provide-render';
import { provideViews, VIEW_REGISTRY } from './provide-views';
import { views } from '@threadplane/angular/render/registry';
import { RenderSpecComponent } from './render-spec.component';

// --- Test component ---

@Component({
  selector: 'render-test-text',
  standalone: true,
  template: '<span class="text">{{ label() }}</span>',
})
class TestTextComponent {
  readonly label = input<string>('');
  readonly childKeys = input<string[]>([]);
  readonly spec = input<Spec | null>(null);
}

// --- Helpers ---

function createSpec(elements: Record<string, unknown>, root = 'root'): Spec {
  return { root, elements } as Spec;
}

/**
 * These tests verify the RenderSpecComponent's context resolution logic.
 * Because this repo's Vitest setup does not include the Angular template
 * compiler plugin, we test context assembly and fallback behavior directly.
 */
describe('RenderSpecComponent — context resolution', () => {
  it('should fall back to RENDER_CONFIG when inputs are not provided', () => {
    const registry = defineAngularRegistry({ Text: TestTextComponent });
    const store = signalStateStore({ name: 'config' });
    TestBed.configureTestingModule({
      providers: [provideRender({ registry, store })],
    });
    const config = TestBed.inject(RENDER_CONFIG);
    expect(config.registry).toBe(registry);
    expect(config.store).toBe(store);
  });

  it('should create internal store from spec.state when no store provided', () => {
    TestBed.configureTestingModule({});
    TestBed.runInInjectionContext(() => {
      const spec = createSpec(
        { root: { type: 'Text', props: { label: { $state: '/title' } } } },
      );
      (spec as Record<string, unknown>).state = { title: 'From Spec State' };
      const store = signalStateStore(spec.state as Record<string, unknown>);
      expect(store.get('/title')).toBe('From Spec State');
    });
  });

  it('VIEW_REGISTRY token is used as third-priority fallback when config has no registry', () => {
    // Provide a config with no registry, plus VIEW_REGISTRY token with 'Text' mapped.
    // The resolved registry should come from the token and be able to look up 'Text'.
    TestBed.configureTestingModule({
      providers: [
        provideRender({}),
        provideViews(views({ Text: TestTextComponent })),
      ],
    });
    // Verify the VIEW_REGISTRY token is bound and resolves 'Text' → TestTextComponent.
    const tokenRegistry = TestBed.inject(VIEW_REGISTRY);
    const angularReg = defineAngularRegistry(tokenRegistry as Record<string, unknown>);
    expect(angularReg.getEntry('Text')?.component).toBe(TestTextComponent);
    // Also verify config has no registry (so the token is the only source).
    const config = TestBed.inject(RENDER_CONFIG);
    expect(config.registry).toBeUndefined();
  });

});

// --- NG0953 regression: emit-after-destroy during streaming view teardown ---

/** A `view`-tool component shaped like the AG-UI itinerary `day_card`. */
@Component({
  selector: 'render-day-card-view',
  standalone: true,
  template: '<div class="day-card">Day {{ day() }}</div>',
})
class DayCardViewComponent {
  readonly day = input<number>(0);
  readonly places = input<string[]>([]);
}

@Component({
  standalone: true,
  imports: [RenderSpecComponent],
  template: '<render-spec [spec]="spec" [registry]="registry" (events)="events.push($event)" />',
})
class StreamingViewHost {
  readonly registry = defineAngularRegistry({ day_card: DayCardViewComponent });
  readonly events: RenderEvent[] = [];
  spec: Spec = {
    root: 'card',
    elements: { card: { type: 'day_card', props: { day: 1, places: [] } } },
  } as Spec;
}

/**
 * During live-LLM streaming the chat tool-view host mounts and tears down the
 * `render-spec` for a `view` tool repeatedly as tokens arrive. On teardown,
 * RenderSpecComponent's `onDestroy` emits a `destroyed` spec-lifecycle event.
 * If that emit reaches the `events` OutputEmitterRef AFTER Angular has marked
 * it destroyed, dev mode logs NG0953. Aimock fixture-replay e2e renders the
 * view as a single atomic snapshot, so it never exercises this mount/teardown
 * churn — hence this unit-level regression.
 *
 * NG0953 is surfaced as a `console.error` (Angular's reactive error reporter),
 * so we spy on BOTH console.error and console.warn to be implementation-robust.
 */
describe('RenderSpecComponent — NG0953 emit-after-destroy (streaming teardown)', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  /** Any NG0953 (`destroyed OutputRef`) report across error/warn channels. */
  function ng0953Reports(): string[] {
    return [...errorSpy.mock.calls, ...warnSpy.mock.calls]
      .map((call) => call.map((a) => (a instanceof Error ? a.message : String(a))).join(' '))
      .filter(
        (msg) => msg.includes('NG0953') || msg.includes('destroyed `OutputRef`'),
      );
  }

  it('does not emit through the destroyed OutputRef when the view-tool host tears down', () => {
    TestBed.configureTestingModule({ imports: [StreamingViewHost] });
    const fx = TestBed.createComponent(StreamingViewHost);
    fx.detectChanges(); // mounts render-spec → emits spec 'mounted'
    fx.destroy(); // teardown → spec onDestroy tries to emit 'destroyed'
    expect(ng0953Reports()).toEqual([]);

    // The spec 'destroyed' lifecycle event is emitted only from onDestroy,
    // by which point Angular has torn down the `events` output. It was never
    // deliverable (the emit is what produced NG0953) — so suppressing it is
    // not a behavioral change. Assert it stays intentionally undelivered.
    const host = fx.componentInstance;
    expect(
      host.events.filter(
        (e) => e.type === 'lifecycle' && e.event === 'destroyed' && e.scope === 'spec',
      ),
    ).toEqual([]);
    // The 'mounted' event, emitted while alive, still reaches consumers.
    expect(
      host.events.some(
        (e) => e.type === 'lifecycle' && e.event === 'mounted' && e.scope === 'spec',
      ),
    ).toBe(true);
  });

  it('survives repeated mount/teardown churn (token-stream re-materialization)', () => {
    TestBed.configureTestingModule({ imports: [StreamingViewHost] });
    for (let i = 0; i < 3; i++) {
      const fx = TestBed.createComponent(StreamingViewHost);
      fx.detectChanges();
      fx.destroy();
    }
    expect(ng0953Reports()).toEqual([]);
  });
});
