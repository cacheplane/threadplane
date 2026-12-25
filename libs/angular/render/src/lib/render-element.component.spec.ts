import { describe, it, expect, beforeEach } from 'vitest';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { Spec } from '@json-render/core';

import { defineAngularRegistry } from '@threadplane/angular/render/registry';
import { signalStateStore } from '@threadplane/angular/render/registry';
import { RenderElementComponent } from './render-element.component';
import { RenderSpecComponent } from './render-spec.component';

// --- Test components ---

@Component({
  selector: 'render-test-text',
  standalone: true,
  template: '<span>{{ label() }}</span>',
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

describe('RenderElementComponent — pipeline logic', () => {
  it('should look up element from spec and resolve component class', () => {
    const registry = defineAngularRegistry({ Text: TestTextComponent });
    const spec = createSpec({
      root: { type: 'Text', props: { label: 'Hello' } },
    });
    const el = spec.elements['root'];
    expect(el).toBeDefined();
    expect(el.type).toBe('Text');
    expect(registry.getEntry(el.type)?.component).toBe(TestTextComponent);
  });

  it('should return undefined for unknown element type', () => {
    const registry = defineAngularRegistry({ Text: TestTextComponent });
    const spec = createSpec({
      root: { type: 'UnknownWidget', props: { label: 'Nope' } },
    });
    const el = spec.elements['root'];
    expect(registry.getEntry(el.type)).toBeUndefined();
  });

});

@Component({
  imports: [RenderElementComponent],
  template: `
    @for (key of childKeys(); track key) {
      <render-element [elementKey]="key" [spec]="spec()" />
    }
  `,
})
class TestContainerComponent {
  readonly childKeys = input.required<string[]>();
  readonly spec = input.required<Spec>();
}

describe('RenderElementComponent — children rendering', () => {
  it('preserves the selected element across sibling updates and clears a missing key', () => {
    TestBed.configureTestingModule({
      providers: [{
        provide: RENDER_CONTEXT,
        useValue: { store: signalStateStore({}), registry: defineAngularRegistry({ Text: TestTextComponent }) },
      }],
    });
    const fixture = TestBed.createComponent(RenderElementComponent);
    const selected = { type: 'Text', props: { label: 'Selected' }, children: ['child'] };
    const first = createSpec({ selected, child: { type: 'Text', props: { label: 'A' } } }, 'selected');
    fixture.componentRef.setInput('elementKey', 'selected');
    fixture.componentRef.setInput('spec', first);
    fixture.detectChanges();
    const view: TestTextComponent = fixture.debugElement.query(By.directive(TestTextComponent)).componentInstance;
    expect(view.childKeys()).toEqual(['child']);
    expect(view.spec()).toBe(first);
    expect(fixture.componentInstance.element()).toBe(selected);

    const next = createSpec({ selected, child: { type: 'Text', props: { label: 'B' } } }, 'selected');
    fixture.componentRef.setInput('spec', next);
    fixture.detectChanges();
    expect(fixture.componentInstance.element()).toBe(selected);
    expect(view.spec()).toBe(next);

    fixture.componentRef.setInput('elementKey', 'child');
    fixture.detectChanges();
    expect(view.label()).toBe('B');
    expect(view.childKeys()).toEqual([]);
    fixture.componentRef.setInput('elementKey', 'missing');
    fixture.detectChanges();
    expect(fixture.componentInstance.element()).toBeUndefined();
    expect(fixture.nativeElement.querySelector('span')).toBeNull();
  });

  it('passes ordered child keys and the same spec through nested containers to live leaves', () => {
    const registry = defineAngularRegistry({ Container: TestContainerComponent, Text: TestTextComponent });
    const store = signalStateStore({ title: 'Deep leaf' });
    const spec: Spec = {
      root: 'root',
      elements: {
        root: { type: 'Container', props: {}, children: ['heading', 'body', 'footer'] },
        footer: { type: 'Text', props: { label: 'Footer' } },
        body: { type: 'Container', props: {}, children: ['section'] },
        section: { type: 'Container', props: {}, children: ['leaf'] },
        leaf: { type: 'Text', props: { label: { $state: '/title' } } },
        heading: { type: 'Text', props: { label: 'Heading' } },
      },
    };
    const fixture = TestBed.createComponent(RenderSpecComponent);
    fixture.componentRef.setInput('registry', registry);
    fixture.componentRef.setInput('store', store);
    fixture.componentRef.setInput('spec', spec);
    fixture.detectChanges();

    const containers: TestContainerComponent[] = fixture.debugElement
      .queryAll(By.directive(TestContainerComponent))
      .map(node => node.componentInstance);
    expect(containers.map(view => view.childKeys())).toEqual([
      ['heading', 'body', 'footer'], ['section'], ['leaf'],
    ]);
    for (const container of containers) expect(container.spec()).toBe(spec);
    const leaves: TestTextComponent[] = fixture.debugElement
      .queryAll(By.directive(TestTextComponent))
      .map(node => node.componentInstance);
    expect(leaves.map(view => view.label())).toEqual(['Heading', 'Deep leaf', 'Footer']);
    for (const leaf of leaves) expect(leaf.spec()).toBe(spec);

    store.set('/title', 'Updated');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(Array.from(root.querySelectorAll('span'), node => node.textContent)).toEqual(['Heading', 'Updated', 'Footer']);
  });
});

// --- Fallback gate tests (Task 1.3) ---

import { Component as Cmp2, Input } from '@angular/core';
import { RENDER_CONTEXT } from './contexts/render-context';

@Cmp2({ standalone: true, template: '<span data-test="real">label={{ label }}</span>' })
class FakeRealCmp {
  @Input() label?: string;
}

@Cmp2({ standalone: true, template: '<span data-test="fallback">SKEL</span>' })
class FakeFallbackCmp {}

function specWithBinding(): Spec {
  return {
    root: 'btn1',
    elements: {
      btn1: { type: 'button', props: { label: { $state: '/label' } } },
    },
  } as Spec;
}

@Cmp2({
  standalone: true,
  imports: [RenderElementComponent],
  template: `<render-element [elementKey]="'btn1'" [spec]="spec" />`,
})
class FallbackHost {
  spec = specWithBinding();
}

describe('RenderElementComponent — fallback gate', () => {
  let store: ReturnType<typeof signalStateStore>;
  beforeEach(() => {
    store = signalStateStore({ });
    TestBed.configureTestingModule({
      imports: [FallbackHost],
      providers: [{
        provide: RENDER_CONTEXT,
        useValue: {
          store,
          registry: defineAngularRegistry({
            button: { component: FakeRealCmp, fallback: FakeFallbackCmp },
          }),
          functions: {},
          handlers: {},
        },
      }],
    });
  });

  it('renders the fallback when a state-bound prop resolves to undefined', () => {
    const fx = TestBed.createComponent(FallbackHost);
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="fallback"]')).toBeTruthy();
    expect(fx.nativeElement.querySelector('[data-test="real"]')).toBeNull();
  });

  it.each([false, true])('checks props on the first visible render (repeat=%s)', (repeat) => {
    const fx = TestBed.createComponent(FallbackHost);
    const button = fx.componentInstance.spec.elements['btn1'];
    button.visible = { $state: '/show' };
    if (repeat) button.repeat = { statePath: '/rows' };
    store.update({ '/rows': [{}], '/show': false, '/label': 'Earlier value' });
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test]')).toBeNull();

    store.update({ '/show': true, '/label': undefined });
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="fallback"]')).toBeTruthy();
    expect(fx.nativeElement.querySelector('[data-test="real"]')).toBeNull();

    store.set('/label', 'Ready');
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="real"]').textContent).toContain('Ready');
    expect(fx.nativeElement.querySelector('[data-test="fallback"]')).toBeNull();
  });

  it.each([false, true])('checks readiness again after a visible outlet was hidden (repeat=%s)', (repeat) => {
    const fx = TestBed.createComponent(FallbackHost);
    const button = fx.componentInstance.spec.elements['btn1'];
    button.visible = { $state: '/show' };
    if (repeat) button.repeat = { statePath: '/rows' };
    store.update({ '/rows': [{}], '/show': true, '/label': 'Ready' });
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="real"]')).toBeTruthy();

    store.set('/show', false);
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test]')).toBeNull();
    store.update({ '/show': true, '/label': undefined });
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="fallback"]')).toBeTruthy();
  });

  it('renders the real component once the state-bound prop is populated', () => {
    store.set('/label', 'click me');
    const fx = TestBed.createComponent(FallbackHost);
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="real"]')).toBeTruthy();
    expect(fx.nativeElement.querySelector('[data-test="fallback"]')).toBeNull();
  });

  it('null counts as ready (not undefined)', () => {
    store.set('/label', null);
    const fx = TestBed.createComponent(FallbackHost);
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="real"]')).toBeTruthy();
  });

  it('monotonic: once real mounts, a later undefined does not revert to fallback', async () => {
    store.set('/label', 'click me');
    const fx = TestBed.createComponent(FallbackHost);
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="real"]')).toBeTruthy();

    // Flush microtasks so the mountedReal latch flips.
    await Promise.resolve();

    // Now CLEAR the binding — undefined again.
    store.set('/label', undefined);
    fx.detectChanges();
    // Still real, never reverts.
    expect(fx.nativeElement.querySelector('[data-test="real"]')).toBeTruthy();
    expect(fx.nativeElement.querySelector('[data-test="fallback"]')).toBeNull();
  });
});

// --- RenderHost tests (Task 4) ---

import { Component as HostCmp } from '@angular/core';
import { injectRenderHost } from '@threadplane/angular/render/registry';
import type { RenderEvent } from './render-event';

@HostCmp({ standalone: true, template: '<button (click)="fire()">go</button>' })
class ResultEmitter {
  private readonly host = injectRenderHost();
  fire() { this.host.result({ picked: 2 }); }
}

@HostCmp({
  standalone: true,
  imports: [RenderElementComponent],
  template: `<render-element [elementKey]="'w1'" [spec]="spec" />`,
})
class ResultHost {
  spec = { root: 'w1', elements: { w1: { type: 'emitter', props: {} } } } as Spec;
}

describe('RenderElementComponent — RenderHost', () => {
  it('result(value) reaches the host as a RenderResultEvent', () => {
    const events: RenderEvent[] = [];
    const store = signalStateStore({});
    TestBed.configureTestingModule({
      imports: [ResultHost],
      providers: [{
        provide: RENDER_CONTEXT,
        useValue: {
          store,
          registry: defineAngularRegistry({ emitter: ResultEmitter }),
          functions: {},
          handlers: {},
          emitEvent: (e: RenderEvent) => events.push(e),
        },
      }],
    });
    const fx = TestBed.createComponent(ResultHost);
    fx.detectChanges();
    fx.nativeElement.querySelector('button').click();
    expect(events).toContainEqual({ type: 'result', value: { picked: 2 }, elementKey: 'w1' });
  });

  it('set(path, value) writes the render state store', () => {
    const store = signalStateStore({});
    @HostCmp({ standalone: true, template: '' })
    class SetterCmp {
      private readonly host = injectRenderHost();
      constructor() { this.host.set('/seats', 3); }
    }
    @HostCmp({
      standalone: true,
      imports: [RenderElementComponent],
      template: `<render-element [elementKey]="'s1'" [spec]="spec" />`,
    })
    class SetHost { spec = { root: 's1', elements: { s1: { type: 'setter', props: {} } } } as Spec; }
    TestBed.configureTestingModule({
      imports: [SetHost],
      providers: [{
        provide: RENDER_CONTEXT,
        useValue: { store, registry: defineAngularRegistry({ setter: SetterCmp }), functions: {}, handlers: {} },
      }],
    });
    const fx = TestBed.createComponent(SetHost);
    fx.detectChanges();
    expect(store.getSnapshot()).toMatchObject({ seats: 3 });
  });
});

// --- VIEW_REGISTRY token-fallback tests (Task 2) ---

import { provideRender } from './provide-render';
import { provideViews } from './provide-views';
import { views } from '@threadplane/angular/render/registry';

@Cmp2({ standalone: true, template: '<span data-test="token-comp">TOKEN</span>' })
class TokenComp {}

function specForTokenType(): Spec {
  return {
    root: 'el1',
    elements: {
      el1: { type: 'tokenType', props: {} },
    },
  } as Spec;
}

@Cmp2({
  standalone: true,
  imports: [RenderSpecComponent],
  template: `<render-spec [spec]="spec" />`,
})
class TokenRegistryHost {
  spec = specForTokenType();
}

describe('RenderSpecComponent — VIEW_REGISTRY token-fallback (Task 2)', () => {
  it('VIEW_REGISTRY token: renders component resolved from token when config has no registry', () => {
    // provideRender with no registry + provideViews with tokenType → TokenComp.
    // RenderSpecComponent should fall back to VIEW_REGISTRY and render TokenComp.
    TestBed.configureTestingModule({
      imports: [TokenRegistryHost],
      providers: [
        provideRender({}),
        provideViews(views({ tokenType: TokenComp })),
      ],
    });
    const fx = TestBed.createComponent(TokenRegistryHost);
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="token-comp"]')).toBeTruthy();
  });

  it('null-path regression: unknown type with no registry anywhere renders nothing (mountClass null)', () => {
    // No registry at all — component for an unknown type is null → nothing renders.
    const emptyStore = signalStateStore({});
    TestBed.configureTestingModule({
      imports: [FallbackHost],
      providers: [{
        provide: RENDER_CONTEXT,
        useValue: {
          store: emptyStore,
          registry: defineAngularRegistry({}),
          functions: {},
          handlers: {},
        },
      }],
    });
    // btn1 has type 'button' but registry is empty — nothing should render.
    const fx = TestBed.createComponent(FallbackHost);
    fx.detectChanges();
    expect(fx.nativeElement.querySelector('[data-test="real"]')).toBeNull();
    expect(fx.nativeElement.querySelector('[data-test="fallback"]')).toBeNull();
  });
});

// --- Readiness gate tests — schema-aware (RT3) ---
