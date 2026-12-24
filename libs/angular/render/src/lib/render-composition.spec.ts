import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { createDirectiveRegistry, resolvePropValue, type Spec } from '@json-render/core';
import { defineAngularRegistry, signalStateStore, type RenderConfig } from '@threadplane/angular/render/registry';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v4';
import { injectRenderHost } from '@threadplane/angular/render/registry';
import { provideRender } from './provide-render';
import { RenderElementComponent } from './render-element.component';
import type { RenderEvent } from './render-event';
import { RenderSpecComponent } from './render-spec.component';

@Component({
  imports: [RenderElementComponent],
  template: `
    @for (key of slotKeys()['header']; track key) {
      <header><render-element [elementKey]="key" [spec]="spec()" /></header>
    }
    @for (key of childKeys(); track key) {
      <render-element [elementKey]="key" [spec]="spec()" />
    }
  `,
})
class PanelComponent {
  readonly slotKeys = input<Record<string, string[]>>({});
  readonly childKeys = input<string[]>([]);
  readonly spec = input.required<Spec>();
}

@Component({
  template: `<button (click)="host.set(bindings()['label'], 'edited')">{{ label() }}</button>`,
})
class EditorComponent {
  readonly label = input<string>('');
  readonly bindings = input<Record<string, string>>({});
  readonly host = injectRenderHost();
}

function directives(prefix: string) {
  return createDirectiveRegistry([{
    name: '$prefix',
    schema: z.object({ $prefix: z.unknown() }),
    resolve: (value, ctx) => prefix + resolvePropValue((value as { $prefix: unknown }).$prefix, ctx),
  }]);
}

@Component({
  template: `<button (click)="host.emit('save')">{{ label() }}</button>`,
})
class SaveComponent {
  readonly host = injectRenderHost();
  readonly label = input<string>();
}

function mount(spec: Spec, handlers?: RenderConfig['handlers']) {
  const store = signalStateStore(spec.state);
  const registry = defineAngularRegistry({ Panel: PanelComponent, Editor: EditorComponent, Save: SaveComponent });
  TestBed.configureTestingModule({
    providers: [provideRender({ store, registry, handlers, directives: directives('App ') })],
  });
  const fixture = TestBed.createComponent(RenderSpecComponent);
  fixture.componentRef.setInput('spec', spec);
  fixture.detectChanges();
  return { fixture, root: fixture.nativeElement as HTMLElement, store };
}

describe('RenderSpecComponent composition', () => {
  it.each([false, true])('preserves child actions across writes until the row is removed (%s)', async (remove) => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const report = vi.fn();
    const { fixture, root, store } = mount({
      root: 'panel',
      state: { items: [{ name: 'before' }] },
      elements: {
        panel: { type: 'Panel', props: {}, repeat: { statePath: '/items' }, children: ['save'] },
        save: {
          type: 'Save', props: { label: { $item: 'name' } },
          on: { save: { action: 'save', onSuccess: [
            { set: { '/status': 'saved' } },
            { action: 'wait' },
            { action: 'report', params: { label: { $prefix: { $item: 'name' } } } },
          ] } },
        },
      },
    }, { save: () => undefined, wait: () => gate, report });
    root.querySelector('button')!.click();
    expect(store.get('/status')).toBe('saved');
    fixture.detectChanges();
    store.set('/items', remove ? [] : [{ name: 'after' }]);
    fixture.detectChanges();
    expect(root.querySelector('button')?.textContent).toBe(remove ? undefined : 'after');
    release();
    await gate;
    if (remove) expect(report).not.toHaveBeenCalled();
    else expect(report).toHaveBeenCalledWith({ label: 'App after' });
  });

  it('waits for thenables exactly once before reporting events and resuming steps', async () => {
    const then = vi.fn((resolve: (value: string) => void) => resolve('ok'));
    const { fixture, root, store } = mount({
      root: 'save',
      elements: { save: { type: 'Save', props: {}, on: { save: {
        action: 'save', onSuccess: [{ action: 'wait' }, { set: { '/done': true } }],
      } } } },
    }, { save: () => undefined, wait: () => ({ then }) });
    const events: RenderEvent[] = [];
    fixture.componentInstance.events.subscribe(event => events.push(event));
    root.querySelector('button')!.click();
    expect(store.get('/done')).toBeUndefined();
    await vi.waitFor(() => expect(store.get('/done')).toBe(true));
    expect(then).toHaveBeenCalledOnce();
    expect(events).toContainEqual({ type: 'handler', action: 'wait', params: {}, result: 'ok' });
  });

  it('keeps a legacy slotKeys prop when no slots are provided', () => {
    const { root } = mount({
      root: 'panel',
      elements: {
        panel: { type: 'Panel', props: { slotKeys: { header: ['heading'] } } },
        heading: { type: 'Editor', props: { label: 'Legacy' } },
      },
    });
    expect(root.querySelector('header')?.textContent).toBe('Legacy');
  });

  it('clears named groups without resetting a mounted view’s slot input to undefined', () => {
    const { root, fixture } = mount({
      root: 'panel',
      elements: {
        panel: { type: 'Panel', props: {}, slots: { header: ['heading'] } },
        heading: { type: 'Editor', props: { label: 'Title' } },
      },
    });
    expect(root.querySelector('header')?.textContent).toBe('Title');
    fixture.componentRef.setInput('spec', {
      root: 'panel',
      elements: { panel: { type: 'Panel', props: {} } },
    });
    fixture.detectChanges();
    expect(root.querySelector('header')).toBeNull();
  });

  it('ignores an incomplete list of slot keys while streaming', () => {
    const { root } = mount({
      root: 'panel',
      elements: {
        panel: { type: 'Panel', props: {}, slots: { header: {} } },
      },
    } as unknown as Spec);
    expect(root.querySelector('header')).toBeNull();
  });

  it('resolves directives in props and visibility with a per-spec override', () => {
    const { fixture, root } = mount({
      root: 'panel',
      elements: {
        panel: { type: 'Panel', props: {}, slots: { header: ['heading'] }, children: ['body'] },
        heading: { type: 'Editor', props: { label: { $prefix: 'title' } } },
        body: { type: 'Editor', props: { label: 'shown' }, visible: { $value: { $prefix: 'test' }, eq: 'Local test' } },
      },
    });
    expect(root.querySelector('header')?.textContent).toBe('App title');
    expect(root.textContent).not.toContain('shown');
    fixture.componentRef.setInput('directives', directives('Local '));
    fixture.detectChanges();
    expect(root.querySelector('header')?.textContent).toBe('Local title');
    expect(root.textContent).toContain('shown');
  });

  it('keeps the original parent and row indexes in filtered nested repeats and their slots', () => {
    const { root, store } = mount({
      root: 'groups',
      state: { groups: [
        { title: 'Hidden', rows: [] },
        { title: 'Visible', rows: [{ name: 'hidden' }, { name: 'visible' }] },
      ] },
      elements: {
        groups: {
          type: 'Panel', props: {}, repeat: { statePath: '/groups' },
          visible: { $index: true, eq: 1 }, slots: { header: ['heading'] }, children: ['row'],
        },
        heading: { type: 'Editor', props: { label: { $prefix: { $item: 'title' } } } },
        row: {
          type: 'Editor', props: { label: { $bindItem: 'name' } },
          repeat: { statePath: { $item: 'rows' } },
          visible: { $value: { $prefix: { $item: 'name' } }, eq: 'App visible' },
        },
      },
    });
    expect(root.querySelector('header')?.textContent).toBe('App Visible');
    const buttons = root.querySelectorAll('button');
    expect(Array.from(buttons, button => button.textContent)).toEqual(['App Visible', 'visible']);
    buttons[1].click();
    expect(store.get('/groups/1/rows')).toEqual([{ name: 'hidden' }, { name: 'edited' }]);
  });

  it.each([{}, { statePath: {} }, { statePath: { $item: 'rows' } }, { statePath: 'rows' }])(
    'ignores incomplete or unresolvable repeats %j',
    (repeat) => {
      const { root } = mount({
        root: 'editor',
        elements: { editor: { type: 'Editor', props: {}, repeat } },
      } as Spec);
      expect(root.querySelector('button')).toBeNull();
    },
  );
});
