import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it, expect, vi } from 'vitest';
import { createA2uiRuntime } from '../v1/index.js';
import {
  experimentalFoundationRuntime,
  foundationCatalogId as catalogId,
} from './index.js';
import { foundationSchema } from './schema.js';

const surfaceId = 'trip';
const button = { id: 'root', component: 'Button', labelText: 'Save' };
const create = (components: unknown[], dataModel: object = {}) => ({
  version: '1.0',
  createSurface: { surfaceId, catalogId, components, dataModel },
});
const config = experimentalFoundationRuntime();

it('matches all 26 components and 31 functions of the pinned Foundation alpha', () => {
  const { protocolVersion, catalogId, components, functions, $defs } =
    JSON.parse(
      readFileSync(join(__dirname, '../../schemas/v1/foundation.json'), 'utf8')
    );
  delete $defs.anyComponent;
  delete $defs.anyFunction;
  const schema = JSON.parse(
    JSON.stringify(
      { protocolVersion, catalogId, components, functions, $defs },
      (key, value) =>
        key === 'description' && typeof value === 'string' ? undefined : value
    )
  );
  expect(Object.keys(components)).toHaveLength(26);
  expect(Object.keys(functions)).toHaveLength(31);
  expect(foundationSchema).toEqual(schema);
  expect(Object.keys(config.catalogFunctions![catalogId]).sort()).toEqual(
    Object.keys(functions).sort()
  );
  expect(() => createA2uiRuntime().apply(create([button]))).toThrow();
});

it('evaluates the 27 non-privileged functions using the Foundation schemas', async () => {
  const dates = { a: '2026-04-27', b: '2026-04-28' };
  const pair = { a: 6, b: 3 };
  const calls = {
    areComponentsValid: { componentIds: ['input'] },
    dateEquals: dates,
    dateIsBefore: dates,
    dateIsBeforeOrEqual: dates,
    add: pair,
    subtract: pair,
    multiply: pair,
    divide: pair,
    compare: { ...pair, op: 'gte' },
    equals: pair,
    round: { value: 3.67, decimals: 1 },
    clamp: { value: 8, max: 5 },
    select: { condition: true, then: 'yes', else: 'no' },
    aggregate: {
      items: { '@path': '/cart' },
      op: 'sum',
      field: 'price',
      weightField: 'count',
    },
    required: { value: 'Ada' },
    regex: { pattern: '^[0-9]+$', value: '123' },
    email: { value: 'a@example.org' },
    length: { value: 'Ada', min: 4 },
    numeric: { value: 3, min: 4 },
    and: { values: [true, false] },
    or: { values: [false, true] },
    not: { value: false },
    pluralize: { value: 1, one: 'guest', other: 'guests' },
    formatNumber: { value: 42, decimals: 0 },
    formatCurrency: { value: 42, currency: 'USD' },
    formatDate: { value: '2026-08-26T12:00:00Z', format: 'yyyy' },
    formatString: { value: 'Guest ${/name}' },
  };
  const context = Object.fromEntries(
    Object.entries(calls).map(([name, args]) => [name, { '@call': name, args }])
  );
  const send = vi.fn();
  const runtime = createA2uiRuntime({ ...config, send });
  runtime.apply(
    create(
      [
        { ...button, action: { event: { name: 'verify', context } } },
        {
          id: 'input',
          component: 'TextField',
          value: { '@path': '/name' },
          '@checks': [
            {
              condition: {
                '@call': 'required',
                args: { value: { '@path': '/name' } },
              },
            },
          ],
        },
      ],
      {
        name: 'Ada',
        cart: [
          { price: 10, count: 2 },
          { price: 7, count: 3 },
        ],
      }
    )
  );
  await runtime.surface(surfaceId)?.root?.press();
  expect(send.mock.calls[0][0].action.context).toMatchObject({
    areComponentsValid: true,
    dateEquals: false,
    dateIsBefore: true,
    dateIsBeforeOrEqual: true,
    add: 9,
    subtract: 3,
    multiply: 18,
    divide: 2,
    compare: true,
    equals: false,
    round: 3.7,
    clamp: 5,
    select: 'yes',
    aggregate: 41,
    required: { valid: true },
    regex: { valid: true },
    email: { valid: true },
    length: { valid: false },
    numeric: { valid: false },
    and: false,
    or: true,
    not: true,
    pluralize: 'guest',
    formatNumber: '42',
    formatCurrency: expect.stringContaining('42'),
    formatDate: '2026',
    formatString: 'Guest Ada',
  });

  runtime.dispose();
});
it.each(['setValue', 'toggleValue', 'adjustValue', 'openUrl'])(
  'denies synthetic %s and disables replay',
  async (name) => {
    const args =
      name === 'openUrl'
        ? { url: 'https://example.org' }
        : name === 'setValue'
        ? { path: '/value', value: 3 }
        : name === 'adjustValue'
        ? { path: '/value', delta: 1 }
        : { path: '/value' };
    for (const readOnly of [false, true]) {
      const send = vi.fn(),
        runtime = createA2uiRuntime({ ...config, readOnly, send });
      runtime.apply(
        create(
          [{ ...button, action: { functionCall: { '@call': name, args } } }],
          { value: 1 }
        )
      );
      await runtime
        .surface(surfaceId)
        ?.root?.press({ isTrusted: true, eventPhase: 2 });
      expect(runtime.model(surfaceId)).toEqual({ value: 1 });
      if (readOnly) expect(send).not.toHaveBeenCalled();
      else
        expect(send.mock.calls[0][0]).toMatchObject({
          error: { code: 'EXPRESSION_ERROR' },
        });
      runtime.dispose();
    }
  }
);
it('edits only the selected binding and sends the current nested action once', async () => {
  const send = vi.fn(),
    runtime = createA2uiRuntime({ ...config, send });
  const selected = { '@path': '/chosen' };
  runtime.apply(
    create(
      [
        {
          id: 'root',
          component: 'List',
          items: [
            {
              headline: { '@path': '/title' },
              selected,
              action: { event: { name: 'pick', context: { selected } } },
            },
          ],
        },
      ],
      { chosen: false, title: 'Flight' }
    )
  );
  const root = runtime.surface(surfaceId)!.root!;
  expect(root.canEdit('items.0.headline')).toBe(false);
  expect(root.hasAction('items', 1)).toBe(false);
  root.write('items.0.selected', true);
  await root.press(undefined, 'items', 0);
  expect(runtime.model(surfaceId)).toEqual({ title: 'Flight', chosen: true });
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0].action.context).toEqual({ selected: true });
  runtime.dispose();
});
