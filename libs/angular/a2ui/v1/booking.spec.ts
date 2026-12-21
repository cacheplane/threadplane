import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Spec } from '@json-render/core';
import {
  basicCatalogId,
  createA2uiRuntime,
  type A2uiNode,
} from '@threadplane/a2ui/v1';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { foundationViews } from '../foundation/public-api';
import type { A2uiV1Catalogs } from './public-api';
import { expect, it, vi } from 'vitest';
import { A2uiV1SurfaceComponent } from './public-api';

@Component({
  standalone: true,
  template: '<strong>{{ node().props["text"] }}</strong>',
})
class HostText {
  readonly node = input.required<A2uiNode>();
  readonly spec = input.required<Spec>();
}

it('selects a node-aware view by catalog and component', () => {
  const runtime = createA2uiRuntime();
  runtime.apply({
    version: '1.0',
    createSurface: {
      surfaceId: 'booking',
      catalogId: basicCatalogId,
      components: [{ id: 'root', component: 'Text', text: 'Lisbon' }],
    },
  });
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 'booking');
  fixture.componentRef.setInput('catalogs', {
    [basicCatalogId]: { Text: HostText },
  });
  fixture.detectChanges();
  expect(fixture.nativeElement.querySelector('strong')?.textContent).toBe(
    'Lisbon'
  );
  runtime.dispose();
});

const { catalog, frames, writableFields } = JSON.parse(
  readFileSync(join(__dirname, '../../../a2ui/schemas/v1/booking.json'), 'utf8')
);

@Component({
  standalone: true,
  template:
    '<button type="button" (click)="node().write(\'endValue\', 320)">Host slider</button>',
})
class HostSlider {
  readonly node = input.required<A2uiNode>();
  readonly spec = input.required<Spec>();
}

function booking(
  views: A2uiV1Catalogs[string] = foundationViews,
  readOnly = false
) {
  const send = vi.fn();
  const runtime = createA2uiRuntime({
    send,
    readOnly,
    catalogs: [catalog],
    writableFields: { [catalog.catalogId]: writableFields },
    catalogActions: [
      {
        catalogId: catalog.catalogId,
        name: 'setValue',
        path: '/reviewOpen',
        update: (_current, args) => args['value'],
      },
    ],
  });
  runtime.apply(frames[0]);
  const catalogs = { [catalog.catalogId]: views };
  const fixture = TestBed.createComponent(A2uiV1SurfaceComponent);
  fixture.componentRef.setInput('runtime', runtime);
  fixture.componentRef.setInput('surfaceId', 'booking');
  fixture.componentRef.setInput('catalogs', catalogs);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  const apply = (frame: unknown) => {
    runtime.apply(frame);
    fixture.detectChanges();
  };
  const set = (path: string, value: number | boolean) =>
    apply({
      version: '1.0',
      updateDataModel: { surfaceId: 'booking', path, value },
    });
  return { runtime, host, send, apply, set, fixture };
}

it('keeps the edited upper bound mounted and focused through streaming updates', () => {
  const { host, runtime, apply, set, fixture } = booking();
  const inputs = () =>
    host.querySelectorAll<HTMLInputElement>('input[type=range]');
  expect(inputs()).toHaveLength(2);
  const [low, high] = Array.from(inputs());
  expect(low.getAttribute('aria-label')).toBe('Minimum nightly budget');
  expect(high.getAttribute('aria-label')).toBe('Maximum nightly budget');
  expect([low.step, high.step]).toEqual(['10', '10']);
  high.focus();
  high.value = '310';
  high.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges();
  expect(runtime.model('booking')).toMatchObject({
    minBudget: 100,
    maxBudget: 310,
  });
  apply(frames[1]);
  set('/minBudget', 120);
  expect(inputs()[0]).toBe(low);
  expect(low.value).toBe('120');
  expect(inputs()[1]).toBe(high);
  expect(high.value).toBe('310');
  expect(document.activeElement).toBe(high);
  runtime.dispose();
});

it('renders named dialog slots and sends one confirmation after cancellation and reopening', async () => {
  const { host, runtime, send, apply, set, fixture } = booking();
  apply(frames[1]);
  const trigger = host.querySelector<HTMLButtonElement>(
    '[data-a2ui-id="review"] button'
  );
  if (!trigger) throw new Error('Missing Basic review trigger');
  expect(trigger.textContent).toContain('Review stay');
  const dialog = host.querySelector('dialog');
  if (!dialog) throw new Error('Missing review dialog');
  // jsdom has no native modal implementation. Browser tests cover focus transfer.
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
  };
  trigger.focus();
  set('/reviewOpen', true);
  expect(dialog.open).toBe(true);
  expect(dialog.getAttribute('aria-label')).toBe('Review your Lisbon stay');
  expect(dialog.textContent).toContain('Lisbon, Portugal');
  const confirm = dialog.querySelector<HTMLButtonElement>(
    '[data-a2ui-id="confirm"] button'
  );
  if (!confirm) throw new Error('Missing confirmation action');
  expect(confirm.textContent).toContain('Save preferences');
  confirm.focus();
  dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
  fixture.detectChanges();
  expect(runtime.model('booking')?.['reviewOpen']).toBe(false);
  expect(dialog.open).toBe(false);
  expect(send).not.toHaveBeenCalled();
  set('/reviewOpen', true);
  confirm.click();
  await fixture.whenStable();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0].action).toMatchObject({
    name: 'confirmBudget',
    sourceComponentId: 'confirm',
  });
  set('/reviewOpen', false);
  expect(dialog.open).toBe(false);
  runtime.dispose();
});

it('lets a host replace only the registered Slider', () => {
  const { host, runtime, apply } = booking({
    ...foundationViews,
    Slider: HostSlider,
  });
  apply(frames[1]);
  const button = host.querySelector<HTMLButtonElement>(
    '[data-a2ui-id="budget"] button'
  );
  if (!button) throw new Error('Missing host override');
  expect(button.textContent).toBe('Host slider');
  button.click();
  expect(runtime.model('booking')?.['maxBudget']).toBe(320);
  expect(host.querySelector('dialog')).toBeTruthy();
  runtime.dispose();
});

it('never falls back to a same-name Basic control when its view is missing', () => {
  const { host, runtime } = booking({});
  expect(host.querySelector('input')).toBeNull();
  runtime.dispose();
});

it('disables both thumbs on a read-only surface', () => {
  const { host, runtime } = booking(foundationViews, true);
  expect(host.querySelectorAll('input[type=range]:disabled')).toHaveLength(2);
  runtime.dispose();
});
