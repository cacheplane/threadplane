import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { createStateStore, type Spec } from '@json-render/core';
import type { RenderEvent } from './render-event';

import { defineAngularRegistry, signalStateStore, views } from '@threadplane/angular/render/registry';
import { provideRender, RENDER_CONFIG } from './provide-render';
import { provideViews, VIEW_REGISTRY } from './provide-views';
import { RenderSpecComponent } from './render-spec.component';

@Component({ template: '<span class="text">{{ label() }}</span>' })
class TestTextComponent {
  readonly label = input<string>('');
}

@Component({ template: '<strong>{{ label() }}</strong>' })
class OverrideTextComponent {
  readonly label = input<string>('');
}

const titleSpec: Spec = {
  root: 'root',
  elements: { root: { type: 'Text', props: { label: { $state: '/title' } } } },
  state: { title: 'From spec' },
};

describe('RenderSpecComponent — context resolution', () => {
  it('waits for initial state when the spec arrives after the host mounts', () => {
    const fixture = TestBed.createComponent(RenderSpecComponent);
    fixture.componentRef.setInput('registry', defineAngularRegistry({ Text: TestTextComponent }));
    fixture.detectChanges();
    fixture.componentRef.setInput('spec', { ...titleSpec, state: undefined });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeTruthy();

    fixture.componentRef.setInput('spec', titleSpec);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text')?.textContent).toBe('From spec');
  });

  it('keeps edits made before the first spec state arrives', () => {
    const fixture = TestBed.createComponent(RenderSpecComponent);
    fixture.componentRef.setInput('registry', defineAngularRegistry({ Text: TestTextComponent }));
    fixture.componentRef.setInput('spec', { ...titleSpec, state: undefined });
    fixture.detectChanges();
    fixture.componentInstance._context().store.set('/title', 'Edited');
    fixture.componentRef.setInput('spec', titleSpec);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text')?.textContent).toBe('Edited');
  });

  it('seeds unrelated bindings even after an early edit', () => {
    const fixture = TestBed.createComponent(RenderSpecComponent);
    fixture.componentRef.setInput('registry', defineAngularRegistry({ Text: TestTextComponent }));
    fixture.componentRef.setInput('spec', { ...titleSpec, state: undefined });
    fixture.detectChanges();
    fixture.componentInstance._context().store.set('/draft', 'Edited');
    fixture.componentRef.setInput('spec', titleSpec);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text')?.textContent).toBe('From spec');
    expect(fixture.componentInstance._context().store.get('/draft')).toBe('Edited');
  });

  it('refreshes bound props and repeated rows on core store notifications', () => {
    const fixture = TestBed.createComponent(RenderSpecComponent);
    const store = createStateStore({ rows: [{}] });
    fixture.componentRef.setInput('registry', defineAngularRegistry({ Text: TestTextComponent }));
    fixture.componentRef.setInput('store', store);
    fixture.componentRef.setInput('spec', {
      root: 'rows',
      elements: {
        rows: { type: 'Text', repeat: { statePath: '/rows' }, props: { label: { $item: 'name' } } },
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeTruthy();
    store.set('/rows', [{ name: 'Ada' }, { name: 'Grace' }]);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(Array.from(root.querySelectorAll('.text'), node => node.textContent)).toEqual(['Ada', 'Grace']);
  });

  it('renders the selected root with direct inputs and clears it for a null spec', () => {
    const fixture = TestBed.createComponent(RenderSpecComponent);
    fixture.componentRef.setInput('registry', defineAngularRegistry({ Text: TestTextComponent }));
    fixture.componentRef.setInput('store', signalStateStore({ title: 'Selected' }));
    fixture.componentRef.setInput('spec', {
      root: 'chosen',
      elements: {
        root: { type: 'Text', props: { label: 'Other' } },
        chosen: { type: 'Text', props: { label: { $state: '/title' } } },
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text')?.textContent).toBe('Selected');

    fixture.componentRef.setInput('spec', null);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('render-element')).toBeNull();
  });

  it('prefers inputs to config, config to views and spec state, and restores config when inputs clear', () => {
    const registry = defineAngularRegistry({ Text: TestTextComponent });
    const store = signalStateStore({ title: 'From config' });
    TestBed.configureTestingModule({
      providers: [provideRender({ registry, store }), provideViews(views({ Text: OverrideTextComponent }))],
    });
    expect(TestBed.inject(RENDER_CONFIG).store).toBe(store);
    const fixture = TestBed.createComponent(RenderSpecComponent);
    const root: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('spec', titleSpec);
    fixture.detectChanges();
    const text = root.querySelector('.text')!;
    expect(text.textContent).toBe('From config');

    fixture.componentRef.setInput('store', signalStateStore({ title: 'From input' }));
    fixture.detectChanges();
    expect(text.textContent).toBe('From input');

    fixture.componentRef.setInput('registry', defineAngularRegistry({ Text: OverrideTextComponent }));
    fixture.detectChanges();
    expect(root.querySelector('strong')?.textContent).toBe('From input');

    fixture.componentRef.setInput('registry', undefined);
    fixture.componentRef.setInput('store', undefined);
    fixture.detectChanges();
    expect(root.querySelector('.text')?.textContent).toBe('From config');
  });

  it('uses provided views and seeds the internal store once from the first spec', () => {
    TestBed.configureTestingModule({
      providers: [provideRender({}), provideViews(views({ Text: TestTextComponent }))],
    });
    const fixture = TestBed.createComponent(RenderSpecComponent);
    fixture.componentRef.setInput('spec', titleSpec);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text')?.textContent).toBe('From spec');

    fixture.componentRef.setInput('spec', { ...titleSpec, state: { title: 'Later' } });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.text')?.textContent).toBe('From spec');
  });

  it('leaves the selected element empty until a registry is supplied', () => {
    const fixture = TestBed.createComponent(RenderSpecComponent);
    expect(TestBed.inject(VIEW_REGISTRY, null)).toBeNull();
    const root: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('spec', titleSpec);
    fixture.detectChanges();
    expect(root.querySelector('render-element')?.childElementCount).toBe(0);

    fixture.componentRef.setInput('registry', defineAngularRegistry({ Text: TestTextComponent }));
    fixture.detectChanges();
    expect(root.querySelector('.text')?.textContent).toBe('From spec');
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
 * `render-spec` for a `view` tool repeatedly as tokens arrive. Emitting through
 * the destroyed output during teardown would log NG0953. Fixture replay
 * renders one atomic snapshot and misses this churn.
 *
 * NG0953 is surfaced as a `console.error` (Angular's reactive error reporter),
 * so we spy on BOTH console.error and console.warn to be implementation-robust.
 */
describe('RenderSpecComponent — NG0953 emit-after-destroy (streaming teardown)', () => {
  let errorSpy: MockInstance<typeof console.error>;
  let warnSpy: MockInstance<typeof console.warn>;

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
      .map((call) => call.map((a: unknown) => (a instanceof Error ? a.message : String(a))).join(' '))
      .filter(
        (msg) => msg.includes('NG0953') || msg.includes('destroyed `OutputRef`'),
      );
  }

  it('does not emit through the destroyed OutputRef when the view-tool host tears down', () => {
    TestBed.configureTestingModule({ imports: [StreamingViewHost] });
    const fx = TestBed.createComponent(StreamingViewHost);
    fx.detectChanges(); // mounts render-spec → emits spec 'mounted'
    fx.destroy();
    expect(ng0953Reports()).toEqual([]);

    // Spec teardown must stay silent once Angular destroys the output.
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
