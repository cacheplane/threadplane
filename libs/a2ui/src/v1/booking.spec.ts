import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { basicCatalogId, createA2uiRuntime, type Model } from './index.js';

const { catalog, frames, writableFields } = JSON.parse(
  readFileSync(join(__dirname, '../../schemas/v1/booking.json'), 'utf8')
);
const action = {
  catalogId: catalog.catalogId,
  name: 'setValue',
  path: '/reviewOpen',
  update: vi.fn((_: unknown, args: Model) => args['value']),
};
const options = {
  catalogs: [catalog],
  writableFields: { [catalog.catalogId]: writableFields },
  catalogActions: [action],
};

function controls(runtime: ReturnType<typeof createA2uiRuntime>) {
  const root = runtime.surface('booking')?.root;
  if (!root) throw Error('Missing booking surface');
  return root.children;
}

it('keeps the optional catalog out of Basic and fails closed without explicit local registration', () => {
  const runtime = createA2uiRuntime();
  expect(runtime.capabilities['1.0'].supportedCatalogIds).toEqual([
    basicCatalogId,
  ]);
  runtime.apply({
    version: '1.0',
    createSurface: {
      surfaceId: 'other',
      catalogId: basicCatalogId,
      components: [{ id: 'root', component: 'Text', text: 'Ready' }],
    },
  });
  expect(() => runtime.apply(frames[0])).toThrow(/catalog/i);
  expect(runtime.surface('booking')).toBeUndefined();
  expect(runtime.surface('other')?.root?.props['text']).toBe('Ready');
  expect(() => createA2uiRuntime({ catalogs: [catalog] })).toThrow();
  expect(() =>
    createA2uiRuntime({ ...options, catalogActions: [action, action] })
  ).toThrow();
  runtime.dispose();
});

it('resolves same-name views, preserves slots and commits independent range edits', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ ...options, send });
  const children = () => controls(runtime);
  frames.forEach(runtime.apply);
  const [slider, dialog] = children();
  expect(slider.acceptsUnqualifiedView).toBe(false);
  expect(dialog.acceptsUnqualifiedView).toBe(true);
  expect(slider.catalogId).toBe(catalog.catalogId);
  expect(slider.canEdit('endValue')).toBe(true);
  expect(slider.canEdit('max')).toBe(false);
  slider.write('max', 1000);
  slider.write('endValue', 310);
  runtime.apply({
    version: '1.0',
    updateDataModel: { surfaceId: 'booking', path: '/minBudget', value: 120 },
  });
  expect(children()[0].props).toMatchObject({
    value: 120,
    endValue: 310,
    max: 500,
  });
  expect(dialog.slots['trigger'][0].catalogId).toBe(basicCatalogId);
  expect(dialog.slots['children'][0].id).toBe('details');
  expect(children()[1].slots['children'][0].props['text']).toContain(
    '€120 – €310 per night'
  );
  expect(dialog.slots['actions'][0].catalogId).toBe(catalog.catalogId);
  await children()[1].slots['trigger'][0].press();
  expect(action.update).not.toHaveBeenCalled();
  expect(runtime.model('booking')?.['reviewOpen']).toBe(false);
  send.mockClear();
  await children()[1].slots['actions'][0].press();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0].action).toMatchObject({
    name: 'confirmBudget',
    sourceComponentId: 'confirm',
    context: { minBudget: 120, maxBudget: 310 },
  });
  const old = children()[0];
  runtime.apply({ version: '1.0', deleteSurface: { surfaceId: 'booking' } });
  frames.forEach(runtime.apply);
  old.write('endValue', 440);
  expect(runtime.model('booking')?.['maxBudget']).toBe(300);
  runtime.dispose();
});
it('keeps model-bound range constraints read-only', () => {
  const runtime = createA2uiRuntime(options);
  const frame = structuredClone(frames[0]);
  frame.createSurface.dataModel.limit = 500;
  frame.createSurface.components[1].max = { '@path': '/limit' };
  runtime.apply(frame);
  const [slider] = controls(runtime);
  expect(slider.canEdit('max')).toBe(false);
  slider.write('max', 900);
  expect(runtime.model('booking')?.['limit']).toBe(500);
  runtime.dispose();
});

it('rejects a stale edit after the agent rebinds a thumb', () => {
  const runtime = createA2uiRuntime(options);
  runtime.apply(frames[0]);
  const old = controls(runtime)[0];
  const slider = frames[0].createSurface.components[1];
  runtime.apply({
    version: '1.0',
    updateComponents: {
      surfaceId: 'booking',
      components: [{ ...slider, endValue: { '@path': '/replacement' } }],
    },
  });
  old.write('endValue', 440);
  expect(runtime.model('booking')).toEqual(frames[0].createSurface.dataModel);
  runtime.dispose();
});

it('keeps replay controls inert', () => {
  const runtime = createA2uiRuntime({ ...options, readOnly: true });
  frames.forEach(runtime.apply);
  const [slider, dialog] = controls(runtime);
  slider.write('endValue', 400);
  dialog.write('open', true);
  expect(runtime.model('booking')).toEqual(frames[0].createSurface.dataModel);
  runtime.dispose();
});
