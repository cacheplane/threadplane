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
it('keeps invalid day values out of actions and shared metadata without rewriting the model', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send, allowDataModel: true });
  const value = { '@path': '/answer' };
  const frame = create(
    [
      { id: 'root', component: 'Column', children: ['save', 'field'] },
      {
        ...button,
        id: 'save',
        action: { event: { name: 'save', context: { answer: value } } },
      },
      label,
      {
        id: 'field',
        component: 'DateTimeInput',
        label: 'Day',
        value,
        enableDate: true,
      },
    ],
    { answer: '2027-02-28' }
  );
  runtime.apply({
    version,
    createSurface: { ...frame.createSurface, sendDataModel: true },
  });
  const retained = runtime.surface(surfaceId)?.root?.children[0];
  if (!retained) throw Error('Missing submit button');
  for (const input of [
    '2027-02-30',
    '0000-01-01',
    '2027-02-01T25:00',
    'no date',
    '  ',
  ]) {
    runtime.apply(update('/answer', input));
    expect(runtime.model(surfaceId)).toEqual({ answer: input });
    expect(
      runtime.surface(surfaceId)?.root?.children[1].errors.length
    ).toBeGreaterThan(0);
    expect(runtime.metadata().a2uiRendererDataModel).toBeUndefined();
    await retained.press();
    expect(send).not.toHaveBeenCalled();
  }
  for (const input of ['', '2028-02-29', '2027-05-06T15:04:03Z']) {
    runtime.apply(update('/answer', input));
    expect(runtime.surface(surfaceId)?.root?.children[0].disabled).toBe(false);
    expect(runtime.metadata().a2uiRendererDataModel).toBeDefined();
  }
  runtime.dispose();
});

it('guards date actions before the field, including retained actions and changing bounds', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  const date = { '@path': '/day' };
  runtime.apply(
    create(
      [
        {
          id: 'root',
          component: 'Column',
          children: ['save', 'date', 'cancel'],
        },
        {
          ...button,
          id: 'save',
          action: { event: { name: 'save', context: { date } } },
        },
        {
          id: 'date',
          component: 'DateTimeInput',
          value: date,
          enableDate: true,
          min: '2027-01-02',
          max: { '@path': '/end' },
        },
        { ...button, id: 'cancel', action: { event: { name: 'cancel' } } },
        label,
      ],
      { day: '2027-01-20', end: '2027-01-10' }
    )
  );
  const nodes = () => runtime.surface(surfaceId)?.root?.children ?? [];
  expect(nodes()[0].disabled).toBe(true);
  expect(nodes()[0].hasAction()).toBe(false);
  await nodes()[0].press();
  expect(send).not.toHaveBeenCalled();
  await nodes()[2].press();
  expect(send.mock.calls[0][0].action.name).toBe('cancel');
  expect(runtime.model(surfaceId)?.['day']).toBe('2027-01-20');
  nodes()[1].edit('2027-01-10');
  const save = nodes()[0];
  expect(save.disabled).toBe(false);
  await save.press();
  expect(send.mock.calls[1][0].action.context).toEqual({ date: '2027-01-10' });
  runtime.apply(update('/end', '2027-01-09'));
  await save.press();
  expect(send).toHaveBeenCalledTimes(2);
  nodes()[1].edit('2027-01-01');
  expect(nodes()[0].disabled).toBe(true);
  nodes()[1].edit('2027-01-02');
  expect(nodes()[0].disabled).toBe(false);
  nodes()[1].edit('');
  expect(nodes()[0].disabled).toBe(false);
  expect(nodes()[1].errors).toEqual([]);
  runtime.dispose();
});

it.each([
  ['23:50', '22:00', '06:00', false, false],
  ['01:00', '22:00', '06:00', false, false],
  ['12:00', '22:00', '06:00', false, true],
  ['12:00:01', '10:00', '12:00', false, true],
  [
    '2027-01-02T06:00:00+05:30',
    '2027-01-02T00:30:00Z',
    '2027-01-02T01:00:00Z',
    true,
    false,
  ],
  [
    '2027-01-02T06:45:00+05:30',
    '2027-01-02T00:30:00Z',
    '2027-01-02T01:00:00Z',
    true,
    true,
  ],
] as const)(
  'checks native time bounds for %s',
  (value, min, max, enableDate, invalid) => {
    const runtime = createA2uiRuntime({ send: vi.fn(), allowDataModel: true });
    const frame = create(
      [
        { id: 'root', component: 'Column', children: ['time', 'save'] },
        {
          id: 'time',
          component: 'DateTimeInput',
          enableDate,
          enableTime: true,
          value: { '@path': '/time' },
          min,
          max,
        },
        { ...button, id: 'save' },
        label,
      ],
      { time: value }
    );
    runtime.apply({
      version,
      createSurface: { ...frame.createSurface, sendDataModel: true },
    });
    const [time, save] = runtime.surface(surfaceId)?.root?.children ?? [];
    expect(time.errors.length > 0).toBe(invalid);
    expect(save.disabled).toBe(invalid);
    expect(runtime.metadata().a2uiRendererDataModel === undefined).toBe(
      invalid
    );
    runtime.dispose();
  }
);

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
it.each(['shortText', 'obscured', 'longText'])(
  'guards hidden line breaks in %s without changing the model',
  async (variant) => {
    const send = vi.fn();
    const runtime = createA2uiRuntime({ send, allowDataModel: true });
    const guest = { '@path': '/guest' };
    const frame = create([
      { id: 'root', component: 'Column', children: ['save', 'field'] },
      { ...button, id: 'save', action: { event: { name: 'save', context: { guest } } } },
      label,
      { id: 'field', component: 'TextField', variant, label: 'Guest', value: guest },
    ], { guest: 'Ada' });
    runtime.apply({ version, createSurface: { ...frame.createSurface, sendDataModel: true } });
    const save = runtime.surface(surfaceId)?.root?.children[0];
    if (!save) throw Error('Missing save button');
    for (const name of ['Ada\nLovelace', 'Ada\rLovelace', 'Ada\r\nLovelace']) {
      runtime.apply(update('/guest', name));
      const blocked = variant !== 'longText';
      expect(runtime.model(surfaceId)).toEqual({ guest: name });
      expect(save.disabled).toBe(blocked);
      expect(!!runtime.metadata().a2uiRendererDataModel).toBe(!blocked);
      await save.press();
      expect(send).toHaveBeenCalledTimes(blocked ? 0 : 1);
      send.mockClear();
    }
    runtime.apply(update('/guest', 'Ada Lovelace'));
    await save.press();
    expect(send.mock.calls[0][0].action.context).toEqual({ guest: 'Ada Lovelace' });
    runtime.dispose();
  }
);

it('keeps invalid amount values out of actions and shared metadata without rewriting the model', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send, allowDataModel: true });
  const value = { '@path': '/answer' };
  const frame = create(
    [
      { id: 'root', component: 'Column', children: ['save', 'field'] },
      {
        ...button,
        id: 'save',
        action: { event: { name: 'save', context: { answer: value } } },
      },
      label,
      {
        id: 'field',
        component: 'TextField',
        label: 'Amount',
        value,
        variant: 'number',
      },
    ],
    { answer: '-12.5' }
  );
  runtime.apply({
    version,
    createSurface: { ...frame.createSurface, sendDataModel: true },
  });
  const retained = runtime.surface(surfaceId)?.root?.children[0];
  if (!retained) throw Error('Missing submit button');
  for (const input of [
    '12.5 USD',
    '0x10',
    '1e999',
    '1.',
    '+2',
    ' ',
    '1e',
    'NaN',
  ]) {
    runtime.apply(update('/answer', input));
    expect(runtime.model(surfaceId)).toEqual({ answer: input });
    expect(
      runtime.surface(surfaceId)?.root?.children[1].errors.length
    ).toBeGreaterThan(0);
    expect(runtime.metadata().a2uiRendererDataModel).toBeUndefined();
    await retained.press();
    expect(send).not.toHaveBeenCalled();
  }
  for (const input of ['', '0', 3, '-.5', '1e-2', '007', '-12.5']) {
    runtime.apply(update('/answer', input));
    expect(runtime.surface(surfaceId)?.root?.children[0].disabled).toBe(false);
    expect(runtime.metadata().a2uiRendererDataModel).toBeDefined();
  }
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
it('keeps invalid consent values out of actions and shared metadata without rewriting the model', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send, allowDataModel: true });
  const value = { '@path': '/answer' };
  const frame = create(
    [
      { id: 'root', component: 'Column', children: ['save', 'field'] },
      {
        ...button,
        id: 'save',
        action: { event: { name: 'save', context: { answer: value } } },
      },
      label,
      { id: 'field', component: 'CheckBox', label: 'Consent', value },
    ],
    { answer: true }
  );
  runtime.apply({
    version,
    createSurface: { ...frame.createSurface, sendDataModel: true },
  });
  const retained = runtime.surface(surfaceId)?.root?.children[0];
  if (!retained) throw Error('Missing submit button');
  for (const input of ['false', 'true', 0, 1, 'yes', [], { approved: true }]) {
    runtime.apply(update('/answer', input));
    expect(runtime.model(surfaceId)).toEqual({ answer: input });
    expect(
      runtime.surface(surfaceId)?.root?.children[1].errors.length
    ).toBeGreaterThan(0);
    expect(runtime.metadata().a2uiRendererDataModel).toBeUndefined();
    await retained.press();
    expect(send).not.toHaveBeenCalled();
  }
  for (const input of [false, true]) {
    runtime.apply(update('/answer', input));
    expect(runtime.surface(surfaceId)?.root?.children[0].disabled).toBe(false);
    expect(runtime.metadata().a2uiRendererDataModel).toBeDefined();
  }
  runtime.dispose();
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
it('keeps invalid seat values out of actions and shared metadata without rewriting the model', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send, allowDataModel: true });
  const value = { '@path': '/answer' };
  const frame = create(
    [
      { id: 'root', component: 'Column', children: ['save', 'field'] },
      {
        ...button,
        id: 'save',
        action: { event: { name: 'save', context: { answer: value } } },
      },
      label,
      {
        id: 'field',
        component: 'ChoicePicker',
        label: 'Seat',
        value,
        options: [
          { label: 'Aisle', value: 'a' },
          { label: 'Window', value: 'b' },
        ],
      },
    ],
    { answer: ['a'] }
  );
  runtime.apply({
    version,
    createSurface: { ...frame.createSurface, sendDataModel: true },
  });
  const retained = runtime.surface(surfaceId)?.root?.children[0];
  if (!retained) throw Error('Missing submit button');
  for (const input of [['a', 'b'], ['gone'], ['b', 'b'], ['a', 'gone']]) {
    runtime.apply(update('/answer', input));
    expect(runtime.model(surfaceId)).toEqual({ answer: input });
    expect(
      runtime.surface(surfaceId)?.root?.children[1].errors.length
    ).toBeGreaterThan(0);
    expect(runtime.metadata().a2uiRendererDataModel).toBeUndefined();
    await retained.press();
    expect(send).not.toHaveBeenCalled();
  }
  for (const input of [[], ['a'], ['b'], 'a']) {
    runtime.apply(update('/answer', input));
    expect(runtime.surface(surfaceId)?.root?.children[0].disabled).toBe(false);
    expect(runtime.metadata().a2uiRendererDataModel).toBeDefined();
  }
  runtime.dispose();
});

it.each([
  ['/seat', ['b']],
  ['/seat/0', 'b'],
] as const)(
  'blocks reads of %s when an option disappears and recovers on return',
  async (path, expected) => {
    const send = vi.fn();
    const runtime = createA2uiRuntime({ send });
    const seat = { '@path': '/seat' };
    const aisle = { label: 'Aisle', value: 'a' };
    const windowSeat = { label: 'Window', value: 'b' };
    const picker = {
      id: 'choice',
      component: 'ChoicePicker',
      variant: 'multipleSelection',
      value: seat,
      options: [aisle, windowSeat],
    };
    runtime.apply(
      create(
        [
          {
            id: 'root',
            component: 'Column',
            children: ['choice', 'save', 'cancel'],
          },
          picker,
          {
            ...button,
            id: 'save',
            action: {
              event: { name: 'save', context: { seat: { '@path': path } } },
            },
          },
          {
            ...button,
            id: 'cancel',
            child: 'cancelLabel',
            action: {
              event: {
                name: 'cancel',
                context: { id: { '@path': '/seatId' } },
              },
            },
          },
          label,
          { ...label, id: 'cancelLabel', text: 'Cancel' },
        ],
        { seat: ['b'], seatId: '7' }
      )
    );
    const change = (options: typeof picker.options) =>
      runtime.apply({
        version,
        updateComponents: {
          surfaceId,
          components: [{ ...picker, options }],
        },
      });
    change([aisle]);
    const children = runtime.surface(surfaceId)?.root?.children;
    if (!children) throw Error('Missing controls');
    expect(children[0].props['value']).toEqual([]);
    expect(runtime.model(surfaceId)).toEqual({ seat: ['b'], seatId: '7' });
    expect(children[1].disabled).toBe(true);
    expect(children[2].disabled).toBe(false);
    await children[1].press();
    expect(send).not.toHaveBeenCalled();
    change([aisle, windowSeat]);
    await runtime.surface(surfaceId)?.root?.children[1].press();
    expect(send.mock.calls[0][0].action.context).toEqual({ seat: expected });
    runtime.dispose();
  }
);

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

it('requires both the slider and date to be in range before a shared submission', async () => {
  const send = vi.fn();
  const runtime = createA2uiRuntime({ send });
  const day = { '@path': '/day' };
  const price = { '@path': '/price' };
  runtime.apply(
    create(
      [
        { id: 'root', component: 'Column', children: ['save', 'slider', 'day'] },
        {
          ...button,
          id: 'save',
          action: { event: { name: 'save', context: { day, price } } },
        },
        { id: 'slider', component: 'Slider', min: 10, max: 20, value: price },
        {
          id: 'day',
          component: 'DateTimeInput',
          enableDate: true,
          max: '2027-01-10',
          value: day,
        },
        label,
      ],
      { price: 75, day: '2027-01-20' }
    )
  );
  const nodes = () => runtime.surface(surfaceId)?.root?.children ?? [];
  expect(nodes()[0].disabled).toBe(true);
  nodes()[1].edit(20);
  expect(nodes()[0].disabled).toBe(true);
  await nodes()[0].press();
  expect(send).not.toHaveBeenCalled();
  nodes()[2].edit('2027-01-10');
  expect(nodes()[0].disabled).toBe(false);
  await nodes()[0].press();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0].action.context).toEqual({
    day: '2027-01-10',
    price: 20,
  });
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
