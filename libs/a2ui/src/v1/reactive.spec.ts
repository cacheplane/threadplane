import { it, expect, vi } from 'vitest';
import { basicCatalogId, createA2uiRuntime, type Model } from './index.js';

const catalogId = 'example.booking';
const rule = {
  catalogId,
  name: 'available',
  acceptArgs: (args: Model) => typeof args['guest'] === 'string',
  acceptResult: (value: unknown) => typeof value === 'boolean',
};
const catalog = {
  protocolVersion: '1.0',
  catalogId,
  components: {},
  functions: {
    available: {
      type: 'object',
      returnType: 'boolean',
      properties: {
        '@call': { const: 'available' },
        args: {
          type: 'object',
          properties: {
            guest: { $ref: 'common_types.json#/$defs/DynamicString' },
          },
          required: ['guest'],
        },
      },
      required: ['@call', 'args'],
    },
  },
};
const version = '1.0';
const check = {
  condition: {
    catalogId,
    '@call': 'available',
    args: { guest: { '@path': '/guest' } },
  },
  message: 'Already booked',
};
const create = (surfaceId: string) => ({
  version,
  createSurface: {
    surfaceId,
    catalogId: basicCatalogId,
    dataModel: { guest: 'Ada' },
    components: [
      { id: 'root', component: 'Column', children: ['field', 'save'] },
      {
        id: 'field',
        component: 'TextField',
        label: 'Guest',
        value: { '@path': '/guest' },
        '@checks': [check],
      },
      {
        id: 'save',
        component: 'Button',
        child: 'label',
        action: { event: { name: 'save' } },
        '@checks': [check],
      },
      { id: 'label', component: 'Text', text: 'Save' },
    ],
  },
});
it('does not send explicit or reactive agent calls from a replayable message', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({
    send,
    disableRpc: true,
    agentFunctions: [rule],
    catalogs: [catalog],
  });
  runtime.apply(create('a'));
  await expect(
    runtime.callAgent('a', {
      catalogId,
      '@call': 'available',
      args: { guest: 'Ada' },
    })
  ).rejects.toThrow();
  expect(send.mock.calls.some(([frame]) => 'callAgentFunction' in frame)).toBe(
    false
  );
  runtime.dispose();
});

it('shares reactive checks only within one surface, recovers and ignores stale replies', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({
    send,
    agentFunctions: [rule],
    catalogs: [catalog],
  });
  const nodes = () => runtime.surface('a')?.root?.children ?? [];
  const requests = () =>
    send.mock.calls.map(([m]) => m.callAgentFunction).filter(Boolean);
  const answer = (index: number, value: unknown) =>
    runtime.apply({
      version,
      agentFunctionResponse: {
        functionCallId: requests()[index].functionCallId,
        value,
      },
    });
  runtime.apply(create('a'));
  runtime.apply(create('b'));
  await vi.waitFor(() => expect(requests()).toHaveLength(2));
  expect(requests().map((x) => x.surfaceId)).toEqual(['a', 'b']);
  expect(requests()[0].callFunction.args).toEqual({ guest: 'Ada' });
  answer(0, false);
  await vi.waitFor(() => expect(nodes()[1].disabled).toBe(true));
  expect(nodes()[0].errors).toEqual(['Already booked']);
  nodes()[0].edit('B');
  await vi.waitFor(() => expect(requests()).toHaveLength(3));
  nodes()[0].edit('C');
  await vi.waitFor(() => expect(requests()).toHaveLength(4));
  answer(3, true);
  await vi.waitFor(() => expect(nodes()[1].disabled).toBe(false));
  answer(2, false);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(nodes()[1].disabled).toBe(false);
  nodes()[0].edit('D');
  await vi.waitFor(() => expect(requests()).toHaveLength(5));
  answer(4, 'yes');
  await vi.waitFor(() => expect(nodes()[1].disabled).toBe(true));
  runtime.apply({ version, deleteSurface: { surfaceId: 'b' } });
  expect(() => answer(1, true)).toThrow();
  runtime.dispose();
});
it('never sends remote checks from history or an unregistered catalog', async () => {
  const send = vi.fn();
  const history = createA2uiRuntime({
    readOnly: true,
    send,
    agentFunctions: [rule],
    catalogs: [catalog],
  });
  history.apply(create('a'));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(send).not.toHaveBeenCalled();
  history.dispose();
  expect(() => createA2uiRuntime({ send, catalogs: [catalog] })).toThrow();
  expect(() =>
    createA2uiRuntime({
      send,
      catalogs: [catalog],
      agentFunctions: [{ ...rule, requiresUserActivation: true }],
    })
  ).toThrow();
});
it('handles ChoicePicker array lengths and compact DynamicString values', () => {
  const runtime = createA2uiRuntime();
  runtime.apply({
    version,
    createSurface: {
      surfaceId: 'a',
      catalogId: basicCatalogId,
      dataModel: { choices: ['one'] },
      components: [
        { id: 'root', component: 'Column', children: ['choices', 'text'] },
        {
          id: 'choices',
          component: 'ChoicePicker',
          label: 'Pick',
          value: { '@path': '/choices' },
          options: [{ label: 'One', value: 'one' }],
          '@checks': [
            {
              condition: {
                '@call': 'length',
                args: { value: { '@path': '/choices' }, min: 1 },
              },
              message: 'Required',
            },
          ],
        },
        { id: 'text', component: 'Text', text: { '@path': '/choices' } },
      ],
    },
  });
  const nodes = () => runtime.surface('a')?.root?.children ?? [];
  expect(nodes()[0].errors).toEqual([]);
  expect(nodes()[1].props['text']).toBe('["one"]');
  nodes()[0].edit([]);
  expect(nodes()[0].errors).toEqual(['Required']);
  runtime.dispose();
});
it('bounds aggregate expansion before SDK validation', () => {
  // Each row fits the collection limit, but a repeated reference expands
  // into millions of JSON values even when the caller skipped JSONL.
  const runtime = createA2uiRuntime();
  const rows = Array(1000).fill(Array(1000).fill(0));
  Object.defineProperty(rows, 900, {
    get: () => {
      throw Error('traversed beyond budget');
    },
  });
  expect(() =>
    runtime.apply({
      version,
      createSurface: {
        surfaceId: 'a',
        catalogId: basicCatalogId,
        dataModel: { rows },
      },
    })
  ).toThrow(/value limit/);
  expect(runtime.surface('a')).toBeUndefined();
  runtime.dispose();
});
it('bounds collection sizes before SDK validation', () => {
  const r = createA2uiRuntime();
  expect(() =>
    r.apply({
      version,
      createSurface: {
        surfaceId: 'a',
        catalogId: basicCatalogId,
        dataModel: { x: Array(10001).fill(0) },
      },
    })
  ).toThrow(/limit/);
  expect(r.surface('a')).toBeUndefined();
  r.dispose();
});
