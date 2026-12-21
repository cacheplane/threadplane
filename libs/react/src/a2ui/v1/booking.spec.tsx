import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { basicCatalogId, createA2uiRuntime } from '@threadplane/a2ui/v1';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { foundationViews } from '../foundation/index.js';
import type { A2uiV1ViewProps, A2uiV1Catalogs } from './index.js';
import { StrictMode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { A2uiV1Surface } from './index.js';

afterEach(cleanup);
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
  const ui = render(
    <A2uiV1Surface
      runtime={runtime}
      surfaceId="booking"
      catalogs={{
        [basicCatalogId]: {
          Text: ({ node }) => <strong>{String(node.props['text'])}</strong>,
        },
      }}
    />
  );
  expect(ui.container.querySelector('strong')?.textContent).toBe('Lisbon');
  runtime.dispose();
});

const { catalog, frames, writableFields } = JSON.parse(
  readFileSync(
    join(__dirname, '../../../../a2ui/schemas/v1/booking.json'),
    'utf8'
  )
);

function HostSlider({ node }: A2uiV1ViewProps) {
  return (
    <button type="button" onClick={() => node.write('endValue', 320)}>
      Host slider
    </button>
  );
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
  const { container: host } = render(
    <StrictMode>
      <A2uiV1Surface
        runtime={runtime}
        surfaceId="booking"
        catalogs={catalogs}
      />
    </StrictMode>
  );
  const apply = (frame: unknown) =>
    act(() => {
      runtime.apply(frame);
    });
  const set = (path: string, value: number | boolean) =>
    apply({
      version: '1.0',
      updateDataModel: { surfaceId: 'booking', path, value },
    });
  return { runtime, host, send, apply, set };
}

it('keeps the edited upper bound mounted and focused through streaming updates', () => {
  const { host, runtime, apply, set } = booking();
  const inputs = () =>
    host.querySelectorAll<HTMLInputElement>('input[type=range]');
  expect(inputs()).toHaveLength(2);
  const [low, high] = Array.from(inputs());
  expect(low.getAttribute('aria-label')).toBe('Minimum nightly budget');
  expect(high.getAttribute('aria-label')).toBe('Maximum nightly budget');
  expect([low.step, high.step]).toEqual(['10', '10']);
  high.focus();
  fireEvent.input(high, { target: { value: '310' } });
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
  const { host, runtime, send, apply, set } = booking();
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
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(runtime.model('booking')?.['reviewOpen']).toBe(false);
  expect(dialog.open).toBe(false);
  expect(send).not.toHaveBeenCalled();
  set('/reviewOpen', true);
  await act(async () => {
    confirm.click();
  });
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
  fireEvent.click(button);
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
