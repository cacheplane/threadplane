import { describe, it, expect, beforeEach } from 'vitest';
import { Component, input } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { Spec, StateStore } from '@json-render/core';
import { defineAngularRegistry, signalStateStore, toRenderRegistry } from '@threadplane/angular/render';
import { a2uiBasicCatalog } from '@threadplane/angular/a2ui';
import { ChatGenerativeUiComponent } from './chat-generative-ui.component';
import { ɵNormalizeJsonRenderSpecPipe } from '@threadplane/angular/render/deferred';

@Component({ template: '<button [disabled]="loading()">Save</button>' })
class SaveView {
  readonly loading = input.required<boolean>();
}

describe('ChatGenerativeUiComponent — spec input', () => {
  it('mounts the deferred view on the first spec, forwards loading changes and clears it on null', async () => {
    const fixture = TestBed.createComponent(ChatGenerativeUiComponent);
    const root: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('registry', defineAngularRegistry({ Save: SaveView }));
    fixture.detectChanges();
    expect(fixture.componentInstance.spec()).toBeNull();
    expect(root.querySelector('render-spec')).toBeNull();

    fixture.componentRef.setInput('spec', {
      root: 'save',
      elements: { save: { type: 'Save', props: {} } },
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const button = root.querySelector('button')!;
    expect(button.disabled).toBe(false);

    fixture.componentRef.setInput('loading', true);
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    fixture.componentRef.setInput('loading', false);
    fixture.detectChanges();
    expect(button.disabled).toBe(false);

    fixture.componentRef.setInput('spec', null);
    fixture.detectChanges();
    expect(root.querySelector('render-spec')).toBeNull();
    expect(root.querySelector('button')).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// F4: json-render specs use the schema-documented `{ statePath: "/x" }` shape
// for state-bound props (the prompt in the example backends says:
//   props: { value: { statePath: "/name" } }
// and `state` carries the initial values). @json-render/core only resolves
// `$state`/`$bindState` expressions, so the raw object fell through to the
// view component and interpolated as the literal string "[object Object]".
// ─────────────────────────────────────────────────────────────────────────────

/** Spec fixture derived from the documented schema shapes (json_render.py):
 * a Text KPI bound via statePath + a Slider whose value/label bind via
 * statePath, with `state` carrying the initial value model. */
const statePathSpec = {
  root: 'col',
  elements: {
    col: { type: 'Column', props: { gap: 'medium' }, children: ['kpi', 'min'] },
    kpi: { type: 'Text', props: { text: { statePath: '/totalRevenue' }, variant: 'h3' } },
    min: {
      type: 'Slider',
      props: {
        label: 'Min revenue (USD)',
        value: { statePath: '/minRevenue' },
        min: 0,
        max: 100000,
      },
    },
  },
  state: { totalRevenue: '$1.2M', minRevenue: 25000 },
} as unknown as Spec;

describe('ChatGenerativeUiComponent — statePath resolution (F4)', () => {
  let fixture: ComponentFixture<ChatGenerativeUiComponent>;
  let store: StateStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ChatGenerativeUiComponent] });
    fixture = TestBed.createComponent(ChatGenerativeUiComponent);
    // An EXPLICIT consumer-provided store (initially EMPTY) — replicate that
    // so spec.state seeding is exercised, not render-spec's internal store
    // creation. (The chat composition itself no longer passes its internal
    // store; only a consumer-supplied store reaches this input.)
    store = signalStateStore({});
    fixture.componentRef.setInput('registry', toRenderRegistry(a2uiBasicCatalog()));
    fixture.componentRef.setInput('store', store);
    fixture.componentRef.setInput('spec', statePathSpec);
  });

  async function render(): Promise<string> {
    fixture.detectChanges();
    TestBed.flushEffects();
    fixture.detectChanges();
    // Generative UI renders in a @defer block: let it load.
    await fixture.whenStable();
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('never renders "[object Object]" for statePath-bound props', async () => {
    const text = await render();
    expect(text).not.toContain('[object Object]');
  });

  it('resolves Text.text bound via statePath against spec.state', async () => {
    const text = await render();
    expect(text).toContain('$1.2M');
  });

  it('resolves Slider value bound via statePath (label shows the number)', async () => {
    const text = await render();
    expect(text).toContain('Min revenue (USD): 25000');
  });

  it('seeds spec.state into the provided store', async () => {
    await render();
    expect(store.get('/totalRevenue')).toBe('$1.2M');
    expect(store.get('/minRevenue')).toBe(25000);
  });

  it('writes slider input back to the bound state path', async () => {
    await render();
    const slider = (fixture.nativeElement as HTMLElement).querySelector(
      'input[type="range"]',
    ) as HTMLInputElement;
    expect(slider).toBeTruthy();
    slider.value = '30000';
    slider.dispatchEvent(new Event('input'));
    expect(store.get('/minRevenue')).toBe(30000);
  });

  it('does not clobber user-modified state when the spec re-emits', async () => {
    await render();
    store.set('/minRevenue', 42000);
    // Re-emit the same spec object graph (streaming re-materializes specs).
    fixture.componentRef.setInput('spec', { ...statePathSpec } as Spec);
    await render();
    expect(store.get('/minRevenue')).toBe(42000);
  });

  it('preserves prefilled values in a replacement store even when they match a previous seed', async () => {
    await render();
    const replacement = signalStateStore({ minRevenue: 25000 });
    fixture.componentRef.setInput('store', replacement);
    fixture.componentRef.setInput('spec', otherStatePathSpec);
    await render();
    expect(replacement.get('/minRevenue')).toBe(25000);
    expect(replacement.get('/totalRevenue')).toBe('$9.9M');
  });

  it('overwrites component-seeded partial chunk values when fuller state streams in', async () => {
    // First emission carries a partial streaming chunk of the value.
    fixture.componentRef.setInput('spec', {
      ...statePathSpec,
      state: { totalRevenue: '$1.', minRevenue: 25000 },
    } as unknown as Spec);
    await render();
    expect(store.get('/totalRevenue')).toBe('$1.');

    // Re-emit with the fuller value — the component wrote '$1.' itself, so
    // it is safe to overwrite (only USER edits are preserved).
    fixture.componentRef.setInput('spec', { ...statePathSpec } as Spec);
    const text = await render();
    expect(store.get('/totalRevenue')).toBe('$1.2M');
    expect(text).toContain('$1.2M');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Store isolation vs. sharing across component instances.
//
// Without a consumer store, each <chat-generative-ui> must be fully isolated:
// render-spec self-seeds a per-instance internal store from spec.state, so two
// dashboards with overlapping state keys (e.g. /totalRevenue on every message
// of a conversation) never collide. This is the regression test for the bug
// where the chat composition's conversation-wide internal store was passed to
// every surface. An EXPLICIT consumer store, by contrast, intentionally has
// shared/live semantics across all surfaces bound to it.
// ─────────────────────────────────────────────────────────────────────────────

/** Spec like statePathSpec but with a different value model for /totalRevenue. */
const otherStatePathSpec = {
  ...statePathSpec,
  state: { totalRevenue: '$9.9M', minRevenue: 75000 },
} as unknown as Spec;

describe('ChatGenerativeUiComponent — store isolation across instances', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ChatGenerativeUiComponent] });
  });

  function createInstance(spec: Spec, store?: StateStore): ComponentFixture<ChatGenerativeUiComponent> {
    const fixture = TestBed.createComponent(ChatGenerativeUiComponent);
    fixture.componentRef.setInput('registry', toRenderRegistry(a2uiBasicCatalog()));
    if (store) fixture.componentRef.setInput('store', store);
    fixture.componentRef.setInput('spec', spec);
    return fixture;
  }

  async function render(fixture: ComponentFixture<ChatGenerativeUiComponent>): Promise<string> {
    fixture.detectChanges();
    TestBed.flushEffects();
    fixture.detectChanges();
    // Generative UI renders in a @defer block: let it load.
    await fixture.whenStable();
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('isolates instances WITHOUT a consumer store — overlapping paths never collide', async () => {
    const a = createInstance(statePathSpec);
    const b = createInstance(otherStatePathSpec);
    const textA = await render(a);
    const textB = await render(b);

    // Each instance renders ITS OWN spec.state values for the same paths.
    expect(textA).toContain('$1.2M');
    expect(textA).not.toContain('$9.9M');
    expect(textB).toContain('$9.9M');
    expect(textB).not.toContain('$1.2M');

    // A user edit inside one surface must not leak into the other.
    const sliderA = (a.nativeElement as HTMLElement).querySelector(
      'input[type="range"]',
    ) as HTMLInputElement;
    sliderA.value = '30000';
    sliderA.dispatchEvent(new Event('input'));
    await render(a);
    expect(await render(b)).toContain('Min revenue (USD): 75000');
  });

  it('shares one EXPLICIT consumer store across instances — first seeder wins, values are live', async () => {
    const shared = signalStateStore({});
    const a = createInstance(statePathSpec, shared);
    const textA = await render(a);
    expect(textA).toContain('$1.2M');

    // Second instance binds the SAME store with different spec.state for the
    // same paths. The paths are already populated (and not by THIS instance),
    // so it must not clobber them: both surfaces show the shared values.
    const b = createInstance(otherStatePathSpec, shared);
    const textB = await render(b);
    expect(shared.get('/totalRevenue')).toBe('$1.2M');
    expect(shared.get('/minRevenue')).toBe(25000);
    expect(textB).toContain('$1.2M');
    expect(textB).not.toContain('$9.9M');

    // Live semantics: a write to the shared store is reflected in BOTH.
    shared.set('/totalRevenue', '$3.0M');
    expect(await render(a)).toContain('$3.0M');
    expect(await render(b)).toContain('$3.0M');
  });
});

describe('normalizeJsonRenderSpec', () => {
  const normalizeJsonRenderSpec = new ɵNormalizeJsonRenderSpecPipe().transform;
  it('rewrites { statePath } props to $bindState + _bindings', () => {
    const out = normalizeJsonRenderSpec(statePathSpec);
    const kpi = out.elements['kpi'] as { props: Record<string, unknown> };
    expect(kpi.props['text']).toEqual({ $bindState: '/totalRevenue' });
    const min = out.elements['min'] as { props: Record<string, unknown> };
    expect(min.props['value']).toEqual({ $bindState: '/minRevenue' });
    expect(min.props['_bindings']).toEqual({ value: '/minRevenue' });
  });

  it('leaves scalar props untouched', () => {
    const out = normalizeJsonRenderSpec(statePathSpec);
    const min = out.elements['min'] as { props: Record<string, unknown> };
    expect(min.props['label']).toBe('Min revenue (USD)');
    expect(min.props['min']).toBe(0);
  });

  it('returns the same reference when no statePath props exist', () => {
    const plain = {
      root: 'a',
      elements: { a: { type: 'Text', props: { text: 'hello' } } },
      state: {},
    } as unknown as Spec;
    expect(normalizeJsonRenderSpec(plain)).toBe(plain);
  });

  it('ignores objects that merely contain a statePath key among others', () => {
    const spec = {
      root: 'a',
      elements: {
        a: { type: 'Text', props: { text: { statePath: '/x', other: 1 } } },
      },
      state: {},
    } as unknown as Spec;
    const out = normalizeJsonRenderSpec(spec);
    const a = out.elements['a'] as { props: Record<string, unknown> };
    expect(a.props['text']).toEqual({ statePath: '/x', other: 1 });
  });
});
