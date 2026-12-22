import { it, expect, vi } from 'vitest';
import {
  createA2uiRuntime,
  basicCatalogId,
  negotiateA2ui,
  type Json,
} from './index.js';
const surfaceId = 's';
const version = '1.0';
const create = (
  components: unknown[],
  dataModel: unknown = {},
  catalogId: string | undefined = basicCatalogId
) => ({
  version,
  createSurface: { surfaceId, catalogId, components, dataModel },
});
const update = (path: string, value: Json) => ({
  version,
  updateDataModel: { surfaceId, path, value },
});
const label = { id: 'label', component: 'Text', text: 'Save' };
const button = {
  id: 'root',
  component: 'Button',
  child: 'label',
  action: { event: { name: 'save' } },
};
it('evaluates all non-privileged Basic functions in the submitted context', async () => {
  const calls = {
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
  const runtime = createA2uiRuntime({ send });
  runtime.apply(
    create(
      [{ ...button, action: { event: { name: 'verify', context } } }, label],
      { name: 'Ada' }
    )
  );
  await runtime.surface(surfaceId)?.root?.press();
  expect(send.mock.calls[0][0].action.context).toMatchObject({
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
it('denies programmatic openUrl and reports exactly one error without the URL', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  const functionCall = {
    '@call': 'openUrl',
    args: { url: 'https://example.invalid/private' },
  };
  runtime.apply(create([{ ...button, action: { functionCall } }, label]));
  await runtime.surface(surfaceId)?.root?.press();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toEqual({
    version,
    error: {
      code: 'EXPRESSION_ERROR',
      surfaceId,
      message: expect.stringContaining('openUrl'),
    },
  });
  expect(JSON.stringify(send.mock.calls)).not.toContain('private');
  runtime.dispose();
});
it('omits absent optional bindings so readiness-aware catalogs can mount inputs', () => {
  const r = createA2uiRuntime();
  r.apply(
    create(
      [
        {
          id: 'root',
          component: 'TextField',
          label: 'Name',
          value: { '@path': '/name' },
        },
      ],
      { name: 'Ada' }
    )
  );
  expect(r.surface(surfaceId)?.root?.props).not.toHaveProperty('placeholder');
  r.dispose();
});
it('maps a simple Markdown heading to native typography without HTML', () => {
  const runtime = createA2uiRuntime();
  runtime.apply(
    create([{ id: 'root', component: 'Text', text: '## Guest <img>' }])
  );
  expect(runtime.surface(surfaceId)?.root?.props).toMatchObject({
    text: 'Guest <img>',
    variant: 'h2',
  });
  runtime.dispose();
});
it('keeps the v1 transport separate from AG-UI and refuses missing catalogs', () => {
  expect(negotiateA2ui({ '1.0': {} })).toBeUndefined();
  const r = createA2uiRuntime();
  expect(r.a2aMetadata()).toEqual({ a2uiRendererCapabilities: r.capabilities });
  r.dispose();
});
it('fails closed on untyped check values and uses structured result precedence', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  runtime.apply(
    create([
      {
        ...button,
        '@checks': [{ condition: { '@path': '/valid' }, message: 'fallback' }],
      },
      label,
    ])
  );
  const root = () => {
    const node = runtime.surface(surfaceId)?.root;
    if (!node) throw Error('Missing root');
    return node;
  };
  expect(root().disabled).toBe(true);
  for (const v of ['true', [], {}, 1, { valid: 'true' }]) {
    runtime.apply(update('/valid', v));
    expect(root().disabled).toBe(true);
    await root().press();
  }
  expect(send).not.toHaveBeenCalled();
  runtime.apply(
    update('/valid', {
      valid: false,
      message: 'specific',
      severity: 'error',
      code: 'CUSTOM',
    })
  );
  expect(root().errors).toEqual(['specific']);
  runtime.apply(
    update('/valid', { valid: false, message: 'advice', severity: 'warning' })
  );
  expect(root().disabled).toBe(false);
  runtime.dispose();
});
it('writes typed values for each Basic input and fences history edits', () => {
  const fields = [
    { id: 'check', component: 'CheckBox', label: 'Agree' },
    {
      id: 'pick',
      component: 'ChoicePicker',
      label: 'Choose',
      options: [{ label: 'First', value: 'one' }],
    },
    {
      id: 'when',
      component: 'DateTimeInput',
      label: 'Date',
      enableDate: true,
      enableTime: false,
    },
    { id: 'slide', component: 'Slider', min: 0, max: 10, steps: 5 },
    {
      id: 'text',
      component: 'TextField',
      label: 'Guest',
      placeholder: 'Full name',
    },
  ];
  const frame = create(
    [
      { id: 'root', component: 'Column', children: fields.map((f) => f.id) },
      ...fields.map((f) => ({ ...f, value: { '@path': '/' + f.id } })),
    ],
    { check: false, pick: [], when: '', slide: 0, text: '' }
  );
  const edits: Json[] = [true, ['one'], '2026-12-01', 4, 'Ada'];
  for (const readOnly of [true, false]) {
    const runtime = createA2uiRuntime({ readOnly });
    runtime.apply(frame);
    for (const [i, field] of fields.entries()) {
      const view = runtime.surface(surfaceId)?.root?.children[i];
      expect(view?.id).toBe(field.id);
      expect(view?.editable).toBe(!readOnly);
      view?.edit(edits[i]);
    }
    expect(runtime.model(surfaceId)).toEqual(
      readOnly
        ? frame.createSurface.dataModel
        : {
            check: true,
            pick: ['one'],
            when: '2026-12-01',
            slide: 4,
            text: 'Ada',
          }
    );
    runtime.dispose();
  }
});
it('keeps edits scoped in templates and unescapes pointer segments', async () => {
  const runtime = createA2uiRuntime({ send: vi.fn() });
  runtime.apply(
    create(
      [
        {
          id: 'root',
          component: 'List',
          children: { componentId: 'row', path: '/items' },
        },
        { id: 'row', component: 'Row', children: ['index', 'name'] },
        {
          id: 'index',
          component: 'Text',
          text: { '@call': '@index', args: { offset: 1 } },
        },
        {
          id: 'name',
          component: 'TextField',
          value: { '@path': 'a~1b~0c' },
          label: 'Guest',
        },
      ],
      { items: [{ 'a/b~c': 'one' }, { 'a/b~c': 'two' }] }
    )
  );
  const rows = runtime.surface(surfaceId)?.root?.children;
  if (!rows) throw Error('Missing template rows');
  expect(rows[1].children[0].props['text']).toBe('2');
  rows[1].children[1].edit('Ada');
  expect(runtime.model(surfaceId)).toEqual({
    items: [{ 'a/b~c': 'one' }, { 'a/b~c': 'Ada' }],
  });
  runtime.dispose();
});
it('keeps the fallback options separate and does not weaken strict input handling', () => {
  const cycle = create([{ id: 'root', component: 'Card', child: 'root' }]);
  const extra = create([{ id: 'root', component: 'Future' }]);
  const template = create(
    [
      {
        id: 'root',
        component: 'List',
        children: { componentId: 'root', path: '/items' },
      },
    ],
    { items: [{}] }
  );
  const theme = {
    ...cycle,
    createSurface: {
      ...cycle.createSurface,
      theme: { primaryColor: '#123456' },
    },
  };
  const strict = createA2uiRuntime();
  for (const bad of [cycle, extra, template, theme]) {
    expect(() => strict.apply(bad)).toThrow();
    expect(strict.surface(surfaceId)).toBeUndefined();
  }
  strict.dispose();
  const r = createA2uiRuntime({ renderFallbacks: true });
  for (const bad of [
    template,
    theme,
    { ...extra, version: 'v0.9' },
    create([{ id: 'root', component: 'TextField' }]),
  ])
    expect(() => r.apply(bad)).toThrow();
  r.apply(cycle);
  expect(r.surface(surfaceId)?.root?.children[0]).toMatchObject({
    state: 'cyclic',
    occupiesLayout: false,
  });
  r.dispose();
});
it('preserves Basic media and icon types while coercing display text on updates', () => {
  const runtime = createA2uiRuntime();
  const value = { '@path': '/value' };
  const icon = { svgPath: 'M0 0h10v10z' };
  try {
    runtime.apply(
      create(
        [
          {
            id: 'root',
            component: 'Column',
            children: ['video', 'icon', 'text'],
          },
          { id: 'video', component: 'Video', url: value, posterUrl: value },
          { id: 'icon', component: 'Icon', name: { '@path': '/icon' } },
          { id: 'text', component: 'Text', text: value },
        ],
        { value: 'clip.mp4', icon: 'home' }
      )
    );
    const props = () =>
      runtime.surface(surfaceId)?.root?.children.map((child) => child.props);
    expect(props()?.[0]).toMatchObject({
      url: 'clip.mp4',
      posterUrl: 'clip.mp4',
    });
    runtime.apply(update('/value', 7));
    runtime.apply(update('/icon', icon));
    expect(props()).toMatchObject([
      { url: undefined, posterUrl: undefined },
      { name: icon },
      { text: '7' },
    ]);
  } finally {
    runtime.dispose();
  }
});
it('counts shared cyclic branches from each entry point before rendering fallbacks', () => {
  // From A, B ends at a placeholder. Entering B directly also expands A's leaves.
  const frame = create([
    {
      id: 'root',
      component: 'Column',
      children: ['a', ...Array(100).fill('b')],
    },
    {
      id: 'a',
      component: 'Column',
      children: ['b', ...Array(100).fill('leaf')],
    },
    { id: 'b', component: 'Card', child: 'a' },
    { id: 'leaf', component: 'Text', text: 'Item' },
  ]);
  const runtime = createA2uiRuntime({ renderFallbacks: true });
  try {
    expect(() => runtime.apply(frame)).toThrow('RECURSION_LIMIT_EXCEEDED');
    expect(runtime.surface(surfaceId)).toBeUndefined();
  } finally {
    runtime.dispose();
  }
});
it('keeps host mutations unavailable without a trusted gesture', async () => {
  const update = vi.fn(() => 1);
  const action = { path: '/counter', update };
  expect(() =>
    createA2uiRuntime({ localActions: { openUrl: action } })
  ).toThrow();
  const runtime = createA2uiRuntime({
    localActions: { incrementCounter: action },
  });
  const functionCall = { '@call': 'incrementCounter', args: { step: 1 } };
  runtime.apply(
    create([{ ...button, action: { functionCall } }, label], { counter: 0 })
  );
  await runtime.surface(surfaceId)?.root?.press();
  expect(update).not.toHaveBeenCalled();
  expect(runtime.model(surfaceId)).toEqual({ counter: 0 });
  runtime.dispose();
});
it('prevents partial creation and reports malformed data and unknown catalogs', () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  for (const frame of [
    create([{ ...label, id: 'root', text: { '@bad': true } }]),
    create([{ ...label, id: 'has-dash' }]),
    create([label], {}, 'https://unregistered.invalid'),
    create([{ ...label, id: 'root', '@catalogId': 'missing' }]),
  ]) {
    expect(() => runtime.apply(frame)).toThrow();
    expect(runtime.surface(surfaceId)).toBeUndefined();
    expect(runtime.model(surfaceId)).toBeUndefined();
  }
  runtime.apply(create([{ ...label, id: 'root' }]));
  expect(() => runtime.apply(update('/bad~2escape', 'oops'))).toThrow();
  expect(() => runtime.apply(update('/', []))).toThrow();
  expect(runtime.model(surfaceId)).toEqual({});
  runtime.dispose();
});
it.each([
  { extensions: { 'x-invalid-key': 'example' } },
  { displayName: 'unexpected' },
])('rejects malformed custom catalog root metadata %o', (metadata) => {
  const catalog = {
    catalogId: 'local',
    protocolVersion: '1.0',
    components: {},
    metadata,
  };
  expect(() => createA2uiRuntime({ catalogs: [catalog] })).toThrow();
});
it('allows declared leaf views in mixed catalogs and exposes metadata', () => {
  const catalogId = 'example.widgets';
  const catalog = {
    catalogId,
    protocolVersion: '1.0',
    components: {
      Badge: {
        type: 'object',
        allowedParents: ['Column'],
        properties: {
          component: { const: 'Badge' },
          title: { type: 'string' },
        },
        required: ['component', 'title'],
      },
    },
  };
  const send = vi.fn();
  const runtime = createA2uiRuntime({ catalogs: [catalog], send });
  expect(() =>
    runtime.apply(
      create([
        { id: 'root', component: 'Row', children: ['badge'] },
        {
          id: 'badge',
          component: 'Badge',
          '@catalogId': catalogId,
          title: 'Hi',
        },
      ])
    )
  ).toThrow(/UNALLOWED_PARENT/);
  expect(runtime.surface(surfaceId)).toBeUndefined();
  expect(send.mock.calls[0][0]).toMatchObject({
    version: '1.0',
    error: { code: 'UNALLOWED_PARENT', surfaceId, path: '/components/1' },
  });
  const metadata = { extensions: { example: 'trace' } };
  runtime.apply(
    create([
      { id: 'root', component: 'Column', children: ['badge'] },
      {
        id: 'badge',
        component: 'Badge',
        '@catalogId': catalogId,
        '@metadata': metadata,
        title: 'Hi',
      },
    ])
  );
  expect(runtime.capabilities['1.0'].supportedCatalogIds).toContain(catalogId);
  expect(runtime.surface(surfaceId)?.root?.children[0]).toMatchObject({
    catalogId,
    metadata,
    props: { title: 'Hi' },
  });
  runtime.dispose();
});
it('round trips a scoped binding only through an authorized RPC contract', async () => {
  const send = vi.fn();
  const run = vi.fn(({ n }) => n);
  const rule = {
    catalogId: 'example',
    name: 'read',
    allowedCallers: 'agentOnly' as const,
    acceptArgs: () => true,
    acceptResult: () => true,
    run,
  };
  const runtime = createA2uiRuntime({ send, rendererFunctions: [rule] });
  runtime.apply(create([{ ...label, id: 'root' }], { n: 'bound' }));
  const request = {
    functionCallId: 'a',
    callFunction: {
      catalogId: 'example',
      '@call': 'read',
      args: { n: { '@path': '/n' } },
    },
  };
  runtime.apply({ version, callRendererFunction: { ...request, surfaceId } });
  runtime.apply({
    version,
    callRendererFunction: { ...request, functionCallId: 'b' },
  });
  expect(run.mock.calls[0][0]).toEqual({ n: 'bound' });
  expect(run.mock.calls[1][0]).toEqual({ n: null });
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  runtime.dispose();
});

it('blocks only actions reading an invalid slider and recovers on correction', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  const score = { '@path': '/score' };
  runtime.apply(
    create(
      [
        {
          id: 'root',
          component: 'Column',
          children: ['save', 'slider', 'cancel'],
        },
        {
          ...button,
          id: 'save',
          action: { event: { name: 'save', context: { score } } },
        },
        {
          id: 'slider',
          component: 'Slider',
          min: 0,
          max: 10,
          steps: 4,
          value: score,
        },
        { ...button, id: 'cancel', action: { event: { name: 'cancel' } } },
        label,
      ],
      { score: 75, other: 'untouched' }
    )
  );
  const nodes = () => runtime.surface(surfaceId)?.root?.children ?? [];
  expect(nodes()[1].props['value']).toBe(10);
  expect(nodes()[1].errors.length).toBeGreaterThan(0);
  expect(nodes()[0].disabled).toBe(true);
  expect(nodes()[0].hasAction()).toBe(false);
  await nodes()[0].press();
  expect(send).not.toHaveBeenCalled();
  await nodes()[2].press();
  expect(send.mock.calls[0][0].action.name).toBe('cancel');
  expect(runtime.model(surfaceId)).toEqual({ score: 75, other: 'untouched' });
  runtime.apply(update('/score', 3.2));
  expect(nodes()[1].props['value']).toBe(2.5);
  expect(nodes()[0].disabled).toBe(true);
  nodes()[1].edit(5);
  expect(nodes()[1].errors).toEqual([]);
  const submit = nodes()[0];
  expect(submit.disabled).toBe(false);
  await submit.press();
  expect(send.mock.calls[1][0].action.context).toEqual({ score: 5 });
  runtime.apply(update('/score', -1));
  await submit.press();
  expect(send).toHaveBeenCalledTimes(2);
  runtime.dispose();
});

it('checks slider references in the correct template scope and accepts decimal steps', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  const value = { '@path': 'amount' };
  runtime.apply(
    create(
      [
        {
          id: 'root',
          component: 'List',
          children: { componentId: 'row', path: '/items' },
        },
        { id: 'row', component: 'Column', children: ['slider', 'submit'] },
        { id: 'slider', component: 'Slider', min: 0, max: 1, steps: 10, value },
        {
          ...button,
          id: 'submit',
          action: { event: { name: 'save', context: { amount: value } } },
        },
        label,
      ],
      { items: [{ amount: 0.3 }, { amount: 0.32 }] }
    )
  );
  const [first, second] = runtime.surface(surfaceId)?.root?.children ?? [];
  expect(first.children[0].props['value']).toBe(0.3);
  expect(first.children[1].disabled).toBe(false);
  expect(second.children[1].disabled).toBe(true);
  await first.children[1].press();
  await second.children[1].press();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0].action.context).toEqual({ amount: 0.3 });
  runtime.dispose();
});

it('keeps invalid shared sliders out of other surfaces’ event metadata', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send, allowDataModel: true });
  const frame = create(
    [
      { id: 'root', component: 'Column', children: ['slider', 'save'] },
      {
        id: 'slider',
        component: 'Slider',
        max: 10,
        value: { '@path': '/score' },
      },
      { ...button, id: 'save' },
      label,
    ],
    { score: 75 }
  );
  runtime.apply({
    version,
    createSurface: { ...frame.createSurface, sendDataModel: true },
  });
  runtime.apply({
    version,
    createSurface: {
      ...create([button, label]).createSurface,
      surfaceId: 'other',
    },
  });
  const nodes = () => runtime.surface(surfaceId)?.root?.children ?? [];
  expect(nodes()[1].disabled).toBe(true);
  await nodes()[1].press();
  expect(send).not.toHaveBeenCalled();
  await runtime.surface('other')?.root?.press();
  expect(send.mock.calls[0][1]).toEqual({});
  nodes()[0].edit(8);
  expect(nodes()[1].disabled).toBe(false);
  await nodes()[1].press();
  expect(send.mock.calls[1][1].a2uiRendererDataModel.surfaces).toEqual({
    [surfaceId]: { score: 8 },
  });
  runtime.dispose();
});

it.each([
  { '@path': '/form' },
  { '@call': 'formatString', args: { value: 'Score ${/form/score}' } },
])('blocks indirect slider reads through %j until corrected', async (field) => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  runtime.apply(
    create(
      [
        { id: 'root', component: 'Column', children: ['slider', 'save'] },
        {
          id: 'slider',
          component: 'Slider',
          max: 10,
          value: { '@path': '/form/score' },
        },
        {
          ...button,
          id: 'save',
          action: { event: { name: 'save', context: { field } } },
        },
        label,
      ],
      { form: { score: 75 } }
    )
  );
  const nodes = () => runtime.surface(surfaceId)?.root?.children ?? [];
  await nodes()[1].press();
  expect(send).not.toHaveBeenCalled();
  nodes()[0].edit(7);
  await nodes()[1].press();
  expect(send.mock.calls[0][0].action.context.field).toEqual(
    '@path' in field ? { score: 7 } : 'Score 7'
  );
  runtime.dispose();
});
