import { describe, it, expect, vi, afterEach } from 'vitest';
import { Component, ErrorHandler, inject, input } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { DEFAULT_MAX_ACTION_STEPS, type Spec } from '@json-render/core';

import { RenderElementComponent } from './render-element.component';
import { RENDER_CONTEXT } from './contexts/render-context';
import { defineAngularRegistry } from '@threadplane/angular/render/registry';
import { signalStateStore } from '@threadplane/angular/render/registry';
import { injectRenderHost, type AngularComponentInputs } from '@threadplane/angular/render/registry';
import { REPEAT_SCOPE } from './contexts/repeat-scope';

/** Fires `emit('click')` with no payload when its button is clicked. */
@Component({
  selector: 'render-test-clicker',
  standalone: true,
  template: '<button (click)="emit()(\'click\')">go</button>',
})
class ClickerComponent {
  readonly emit = input<(event: string) => void>(() => undefined);
}

@Component({
  template: `<button (click)="emit()('click', { seats: 2 }, $event)">Book</button>`,
})
class InputPayloadClicker {
  readonly emit = input.required<AngularComponentInputs['emit']>();
}

@Component({
  template: `<button (click)="host.emit('click', { seats: 2 }, $event)">Book</button>`,
})
class HostPayloadClicker {
  readonly host = injectRenderHost();
}

/** Fires `host.emit('click', payload)` with a caller-supplied payload. */
@Component({
  selector: 'render-test-payload-clicker',
  standalone: true,
  template: '<button (click)="fire($event)">go</button>',
})
class PayloadClickerComponent {
  private readonly host = injectRenderHost();
  fire(event: Event): void {
    this.host.emit('click', event as unknown as Record<string, unknown>);
  }
}

function host(spec: Spec) {
  @Component({
    standalone: true,
    imports: [RenderElementComponent],
    template: `<render-element [elementKey]="spec.root" [spec]="spec" />`,
  })
  class Host {
    readonly spec = spec;
  }
  return Host;
}

interface Harness {
  fixture: ReturnType<typeof TestBed.createComponent>;
  store: ReturnType<typeof signalStateStore>;
  calls: { action: string; params: Record<string, unknown> }[];
  click: () => void;
}

function mount(
  spec: Spec,
  options: {
    initialState?: Record<string, unknown>;
    handlers?: Record<string, (params: Record<string, unknown>) => unknown>;
    component?: unknown;
    confirmAnswer?: boolean;
  } = {},
): Harness {
  const store = signalStateStore(options.initialState ?? {});
  const calls: { action: string; params: Record<string, unknown> }[] = [];
  const declared = options.handlers ?? {};
  const handlers: Record<string, (params: Record<string, unknown>) => unknown> = {};
  for (const name of new Set([...Object.keys(declared), 'noop'])) {
    handlers[name] = (params: Record<string, unknown>) => {
      calls.push({ action: name, params });
      return declared[name]?.(params);
    };
  }
  const HostCmp = host(spec);
  TestBed.configureTestingModule({
    imports: [HostCmp],
    providers: [
      {
        provide: RENDER_CONTEXT,
        useValue: {
          store,
          registry: defineAngularRegistry({
            clicker: (options.component ?? ClickerComponent) as never,
          }),
          functions: {},
          handlers,
        },
      },
    ],
  });
  if (options.confirmAnswer !== undefined) {
    const doc = TestBed.inject(DOCUMENT);
    vi.spyOn(doc.defaultView as Window, 'confirm').mockReturnValue(options.confirmAnswer);
  }
  const fixture = TestBed.createComponent(HostCmp);
  fixture.detectChanges();
  return {
    fixture,
    store,
    calls,
    click: () => {
      (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
      fixture.detectChanges();
    },
  };
}

afterEach(() => vi.restoreAllMocks());

function clickSpec(on: unknown): Spec {
  return {
    root: 'btn',
    elements: { btn: { type: 'clicker', props: {}, on } },
  } as unknown as Spec;
}

// --- (e) params resolution ---

describe('RenderElementComponent — action params resolution', () => {
  it.each([false, true])('merges the emit input payload with resolved params (repeat=%s)', (repeat) => {
    const spec = clickSpec({ click: { action: 'noop', params: { seats: 1, city: repeat ? { $item: 'city' } : 'Porto' } } });
    if (repeat) spec.elements['btn'].repeat = { statePath: '/trips' };
    const h = mount(spec, { component: InputPayloadClicker, initialState: { trips: [{ city: 'Porto' }] } });
    h.click();
    expect(h.calls).toEqual([{ action: 'noop', params: { seats: 2, city: 'Porto' } }]);
  });

  it('runs the click handler in the element injection context', () => {
    const h = mount(clickSpec({ click: { action: 'save' } }), {
      handlers: { save: () => inject(RENDER_CONTEXT).store.set('/saved', true) },
    });
    h.click();
    expect(h.store.get('/saved')).toBe(true);
  });

  it('resolves $state expressions inside params before calling the handler', () => {
    const h = mount(clickSpec({ click: { action: 'pick', params: { id: { $state: '/selected' } } } }), {
      initialState: { selected: 'row-7' },
      handlers: { pick: () => undefined },
    });
    h.click();
    expect(h.calls).toEqual([{ action: 'pick', params: { id: 'row-7' } }]);
  });

  it('leaves literal params untouched and lets the payload win on key collisions', () => {
    const h = mount(clickSpec({ click: { action: 'pick', params: { id: 'literal', keep: 1 } } }), {
      handlers: { pick: () => undefined },
    });
    h.click();
    expect(h.calls[0].params).toEqual({ id: 'literal', keep: 1 });
  });
});

// --- (d) confirm / preventDefault / onSuccess / onError ---

describe('RenderElementComponent — ActionBinding.confirm', () => {
  it('skips the handler when the confirmation is declined', () => {
    const h = mount(
      clickSpec({ click: { action: 'wipe', params: {}, confirm: { title: 'Sure?', message: 'Delete all?' } } }),
      { handlers: { wipe: () => undefined }, confirmAnswer: false },
    );
    h.click();
    expect(h.calls).toEqual([]);
  });

  it('runs the handler when the confirmation is accepted, asking with the configured message', () => {
    const h = mount(
      clickSpec({ click: { action: 'wipe', params: {}, confirm: { title: 'Sure?', message: 'Delete all?' } } }),
      { handlers: { wipe: () => undefined }, confirmAnswer: true },
    );
    h.click();
    expect(h.calls.map((c) => c.action)).toEqual(['wipe']);
    expect(TestBed.inject(DOCUMENT).defaultView!.confirm).toHaveBeenCalledWith('Delete all?');
  });
});

describe('RenderElementComponent — ActionBinding.preventDefault', () => {
  it.each([
    { component: InputPayloadClicker, repeat: false },
    { component: InputPayloadClicker, repeat: true },
    { component: HostPayloadClicker, repeat: false },
    { component: HostPayloadClicker, repeat: true },
  ])('keeps the source event out of action params in $component.name (repeat=$repeat)', ({ component, repeat }) => {
    const spec = clickSpec({ click: { action: 'noop', preventDefault: true } });
    if (repeat) spec.elements['btn'].repeat = { statePath: '/trips' };
    const h = mount(spec, { component, initialState: { trips: [{}] } });
    const button = (h.fixture.nativeElement as HTMLElement).querySelector('button')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(h.calls).toEqual([{ action: 'noop', params: { seats: 2 } }]);
  });

  it('calls preventDefault() on an Event payload', () => {
    const h = mount(clickSpec({ click: { action: 'nav', params: {}, preventDefault: true } }), {
      handlers: { nav: () => undefined },
      component: PayloadClickerComponent,
    });
    const button = (h.fixture.nativeElement as HTMLElement).querySelector('button')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves the event alone when preventDefault is not set', () => {
    const h = mount(clickSpec({ click: { action: 'nav', params: {} } }), {
      handlers: { nav: () => undefined },
      component: PayloadClickerComponent,
    });
    const button = (h.fixture.nativeElement as HTMLElement).querySelector('button')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('RenderElementComponent — ActionBinding.onSuccess', () => {
  it('applies a `set` map after a synchronous handler returns', () => {
    const h = mount(
      clickSpec({ click: { action: 'save', params: {}, onSuccess: { set: { '/saved': true } } } }),
      { initialState: { saved: false }, handlers: { save: () => undefined } },
    );
    h.click();
    expect(h.store.get('/saved')).toBe(true);
  });

  it('applies a `set` map only after an async handler resolves', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const h = mount(
      clickSpec({ click: { action: 'save', params: {}, onSuccess: { set: { '/saved': true } } } }),
      { initialState: { saved: false }, handlers: { save: () => gate } },
    );
    h.click();
    expect(h.store.get('/saved')).toBe(false);
    release();
    await gate;
    await Promise.resolve();
    expect(h.store.get('/saved')).toBe(true);
  });

  it('dispatches a follow-up action', () => {
    const h = mount(
      clickSpec({ click: { action: 'save', params: {}, onSuccess: { action: 'toast' } } }),
      { handlers: { save: () => undefined, toast: () => undefined } },
    );
    h.click();
    expect(h.calls.map((c) => c.action)).toEqual(['save', 'toast']);
  });

  function navigateTo(target: string) {
    const h = mount(
      clickSpec({ click: { action: 'save', params: {}, onSuccess: { navigate: target } } }),
      { handlers: { save: () => undefined } },
    );
    const view = TestBed.inject(DOCUMENT).defaultView!;
    const original = Object.getOwnPropertyDescriptor(view, 'location')!;
    const assign = vi.fn();
    Object.defineProperty(view, 'location', {
      configurable: true,
      value: { href: 'https://app.test/start', assign },
    });
    try {
      h.click();
    } finally {
      Object.defineProperty(view, 'location', original);
    }
    return assign.mock.calls;
  }

  it('navigates to a relative address through the document default view', () => {
    expect(navigateTo('/done')).toEqual([['https://app.test/done']]);
  });

  it('navigates to an absolute web address', () => {
    expect(navigateTo('https://other.test/x')).toEqual([['https://other.test/x']]);
  });

  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'http://[::1',
  ])('does not navigate to %s', (target) => {
    expect(navigateTo(target)).toEqual([]);
  });
});

describe('RenderElementComponent — ActionBinding.onError', () => {
  it('applies a `set` map when a synchronous handler throws, and swallows the throw', () => {
    const h = mount(
      clickSpec({ click: { action: 'save', params: {}, onError: { set: { '/error': '$error.message' } } } }),
      {
        handlers: {
          save: () => { throw new Error('boom'); },
        },
      },
    );
    expect(() => h.click()).not.toThrow();
    expect(h.store.get('/error')).toBe('boom');
  });

  it('applies a `set` map when an async handler rejects', async () => {
    const h = mount(
      clickSpec({ click: { action: 'save', params: {}, onError: { set: { '/error': '$error.message' } } } }),
      { handlers: { save: () => Promise.reject(new Error('nope')) } },
    );
    h.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.store.get('/error')).toBe('nope');
  });

  it('dispatches a follow-up action on failure and does not run onSuccess', () => {
    const h = mount(
      clickSpec({
        click: {
          action: 'save',
          params: {},
          onSuccess: { action: 'toast' },
          onError: { action: 'report' },
        },
      }),
      {
        handlers: {
          save: () => { throw new Error('boom'); },
          toast: () => undefined,
          report: () => undefined,
        },
      },
    );
    h.click();
    expect(h.calls.map((c) => c.action)).toEqual(['save', 'report']);
  });

  it('does not run onSuccess when an async handler rejects', async () => {
    const h = mount(
      clickSpec({
        click: {
          action: 'save',
          params: {},
          onSuccess: { set: { '/saved': true } },
          onError: { set: { '/failed': true } },
        },
      }),
      {
        initialState: { saved: false, failed: false },
        handlers: { save: () => Promise.reject(new Error('nope')) },
      },
    );
    h.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.store.get('/saved')).toBe(false);
    expect(h.store.get('/failed')).toBe(true);
  });
});

describe('RenderElementComponent — ordered action steps', () => {
  it('skips incomplete steps and malformed named params', () => {
    const h = mount(clickSpec({ click: {
      action: 'noop',
      onSuccess: [null, {}, { set: null }, { action: 'noop', params: [] }, { set: { '/done': true } }],
    } }));
    h.click();
    expect(h.calls).toHaveLength(1);
    expect(h.store.get('/done')).toBe(true);
  });

  it('stops silently on a rejected handler without onError', async () => {
    const h = mount(clickSpec({ click: {
      action: 'save',
      onSuccess: [{ set: { '/saved': true } }],
    } }), { handlers: { save: () => Promise.reject(new Error('offline')) } });
    const errors = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockImplementation(() => undefined);
    h.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(errors).not.toHaveBeenCalled();
    expect(h.store.get('/saved')).toBeUndefined();
  });

  it('awaits a named step and resolves later params against the latest state and clicked row', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const spec = clickSpec({ click: {
      action: 'save',
      onSuccess: [
        { set: { '/status': 'saved' } },
        { action: 'wait', params: { status: { $state: '/status' } } },
        { action: 'report', params: { id: { $item: 'id' }, index: { $index: true } } },
      ],
    } });
    spec.elements['btn'].repeat = { statePath: '/items' };
    spec.elements['btn'].visible = { $index: true, eq: 1 };
    const h = mount(spec, {
      initialState: { items: [{ id: 'a' }, { id: 'b' }] },
      handlers: {
        save: () => undefined,
        wait: () => gate,
        report: () => inject(DOCUMENT),
      },
    });
    h.click();
    expect(h.calls).toEqual([
      { action: 'save', params: {} },
      { action: 'wait', params: { status: 'saved' } },
    ]);
    h.store.set('/items/1/id', 'updated');
    release();
    await gate;
    expect(h.calls[2]).toEqual({ action: 'report', params: { id: 'updated', index: 1 } });
  });

  it('routes a rejected success step to ordered error steps and skips remaining success steps', async () => {
    const h = mount(clickSpec({ click: {
      action: 'noop',
      onSuccess: [{ action: 'fail' }, { set: { '/saved': true } }],
      onError: [
        { set: { '/error': '$error.message' } },
        { action: 'report', params: { reason: { $state: '/error' } } },
        { set: { '/reported': true } },
      ],
    } }), {
      handlers: {
        fail: () => Promise.reject(new Error('offline')),
        report: async () => { await Promise.resolve(); },
      },
    });
    h.click();
    await vi.waitFor(() => expect(h.store.get('/reported')).toBe(true));
    expect(h.calls[2]).toEqual({ action: 'report', params: { reason: 'offline' } });
    expect(h.store.get('/saved')).toBeUndefined();
  });

  it('shares the core step limit across success and error handlers', () => {
    const h = mount(clickSpec({ click: {
      action: 'noop',
      onSuccess: [{ action: 'fail' }],
      onError: Array.from({ length: DEFAULT_MAX_ACTION_STEPS }, () => ({ action: 'noop' })),
    } }), { handlers: { fail: () => { throw new Error('failed'); } } });
    h.click();
    expect(h.calls).toHaveLength(1 + DEFAULT_MAX_ACTION_STEPS);
  });

  it('stops the sequence when the element is destroyed during an async step', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const h = mount(clickSpec({ click: {
      action: 'noop',
      onSuccess: [{ action: 'wait' }, { set: { '/saved': true } }],
    } }), { handlers: { wait: () => gate } });
    h.click();
    expect(h.calls.map(call => call.action)).toEqual(['noop', 'wait']);
    h.fixture.destroy();
    release();
    await gate;
    expect(h.store.get('/saved')).toBeUndefined();
  });
});

// --- (f) visible on the repeat branch ---

/** Reads its item straight from the repeat scope, so no prop-readiness gate
 * stands between the repeat branch and the assertion about `visible`. */
@Component({
  selector: 'render-test-row',
  standalone: true,
  template: '<li class="row">{{ name }}</li>',
})
class RowComponent {
  private readonly scope = inject(REPEAT_SCOPE, { optional: true });
  get name(): string {
    return String((this.scope?.item as { name?: string } | undefined)?.name ?? '');
  }
}

describe('RenderElementComponent — visible on the repeat branch', () => {
  function repeatFixture(visible: unknown, items: unknown[]) {
    const spec = {
      root: 'rows',
      elements: {
        rows: {
          type: 'row',
          props: {},
          repeat: { statePath: '/items' },
          visible,
        },
      },
    } as unknown as Spec;
    const store = signalStateStore({ items });
    const HostCmp = host(spec);
    TestBed.configureTestingModule({
      imports: [HostCmp],
      providers: [
        {
          provide: RENDER_CONTEXT,
          useValue: {
            store,
            registry: defineAngularRegistry({ row: RowComponent }),
            functions: {},
            handlers: {},
          },
        },
      ],
    });
    const fx = TestBed.createComponent(HostCmp);
    fx.detectChanges();
    return (fx.nativeElement as HTMLElement).querySelectorAll('.row');
  }

  it('renders only the items whose per-item visible condition holds', () => {
    const rows = repeatFixture({ $item: 'active', eq: true }, [
      { name: 'a', active: true },
      { name: 'b', active: false },
      { name: 'c', active: true },
    ]);
    expect(Array.from(rows, (r) => r.textContent?.trim())).toEqual(['a', 'c']);
  });

  it('renders every item when no visible condition is declared', () => {
    const rows = repeatFixture(undefined, [{ name: 'a' }, { name: 'b' }]);
    expect(rows).toHaveLength(2);
  });

  it('honors an $index condition per repeated item', () => {
    const rows = repeatFixture({ $index: true, eq: 0 }, [{ name: 'a' }, { name: 'b' }]);
    expect(Array.from(rows, (r) => r.textContent?.trim())).toEqual(['a']);
  });

  it('hides every item when the condition is a literal false', () => {
    const rows = repeatFixture(false, [{ name: 'a' }, { name: 'b' }]);
    expect(rows).toHaveLength(0);
  });
});
