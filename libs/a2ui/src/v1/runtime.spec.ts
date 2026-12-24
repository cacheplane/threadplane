import { describe, expect, it, vi } from 'vitest';
import {
  createA2uiRuntime,
  basicCatalogId,
  createA2uiStream,
  negotiateA2ui,
  inspectA2ui,
} from './index.js';
import { A2uiRejection } from './protocol.js';

const surfaceId = 'guest-form';
function guestRoot(runtime: ReturnType<typeof createA2uiRuntime>) {
  const root = runtime.surface(surfaceId)?.root;
  if (!root) throw Error('Missing guest form');
  return root;
}
const guest = { '@path': '/guest' };
const checks = [
  {
    condition: { '@call': 'required', args: { value: guest } },
    message: 'Enter a guest name.',
  },
];
const components = [
  { id: 'root', component: 'Column', children: ['name', 'save'] },
  {
    id: 'name',
    component: 'TextField',
    label: 'Guest',
    value: guest,
    '@checks': checks,
    '@accessibility': { label: guest },
  },
  {
    id: 'save',
    component: 'Button',
    child: 'label',
    '@checks': checks,
    action: {
      event: { name: 'saveGuest', userMessage: guest, context: { guest } },
    },
  },
  { id: 'label', component: 'Text', text: 'Save guest' },
];
const createSurface = { surfaceId, catalogId: basicCatalogId };
const dataModel = { guest: '', list: [1, 2], other: 'keep' };
const inline = {
  version: '1.0',
  createSurface: { ...createSurface, dataModel, components },
};
const remove = { version: '1.0', deleteSurface: { surfaceId } };
const update = (path: string, value: unknown) => ({
  version: '1.0',
  updateDataModel: { surfaceId, path, value },
});
const incremental = [
  { version: '1.0', createSurface },
  { version: '1.0', updateComponents: { surfaceId, components } },
  update('/', dataModel),
];

describe('isolated v1 runtime', () => {
  for (const frames of [[inline], incremental]) {
    it(
      'validates and submits edited values in ' + frames.length + ' frames',
      async () => {
        const send = vi.fn();
        const runtime = createA2uiRuntime({ send });
        const changes = vi.fn();
        runtime.subscribe(changes);
        frames.forEach((frame) => runtime.apply(frame));
        expect(changes).toHaveBeenCalledTimes(frames.length);
        const root = () => guestRoot(runtime);
        const field = () => root().children[0];
        const button = () => root().children[1];
        expect(field().errors).toEqual(['Enter a guest name.']);
        expect(button().disabled).toBe(true);
        await button().press();
        expect(send).not.toHaveBeenCalled();
        field().edit('Ada');
        expect(field().props['value']).toBe('Ada');
        expect(field().accessibility.label).toBe('Ada');
        expect(button().disabled).toBe(false);
        await button().press();
        expect(send.mock.calls[0][0]).toEqual({
          version: '1.0',
          action: expect.objectContaining({
            name: 'saveGuest',
            userMessage: 'Ada',
            context: { guest: 'Ada' },
            surfaceId,
            sourceComponentId: 'save',
          }),
        });
        expect(dataModel.guest).toBe('');
        runtime.dispose();
      }
    );
  }
  it('rejects malformed frames, duplicate and unknown targets before mutation', () => {
    const r = createA2uiRuntime();
    r.apply(inline);
    const before = r.surface(surfaceId);
    for (const frame of [
      inline,
      {},
      { ...remove, version: undefined },
      { ...remove, version: 'v1.0' },
      { ...update('/guest', 'x'), version: 'v0.9' },
      { ...remove, createSurface },
      { ...remove, extra: 1 },
      { version: '1.0', updateDataModel: { surfaceId, path: '/other' } },
      update('/other', undefined),
      { version: '1.0', updateDataModel: { surfaceId: 'missing', value: {} } },
      {
        version: '1.0',
        updateComponents: {
          surfaceId,
          components: [{ id: 'root', component: 'TextField' }],
        },
      },
    ]) {
      expect(() => r.apply(frame)).toThrow();
      expect(r.surface(surfaceId)).toBe(before);
    }
    r.dispose();
  });
  it('deletes by pointer, clears root, isolates generations and owners', async () => {
    const send = vi.fn();
    const r = createA2uiRuntime({ send });
    r.apply(inline);
    const other = createA2uiRuntime();
    other.apply(inline);
    expect(other.surface(surfaceId)?.generation).not.toBe(
      r.surface(surfaceId)?.generation
    );
    r.apply(update('/guest', 'Ada'));
    const stale = guestRoot(r).children;
    r.apply(update('/guest', null));
    r.apply(update('/list/0', null));
    expect(r.model(surfaceId)).toEqual({ list: [null, 2], other: 'keep' });
    r.apply(update('/', null));
    expect(r.model(surfaceId)).toEqual({});
    r.apply(remove);
    r.apply(remove);
    r.apply(inline);
    stale[0].edit('stale');
    await stale[1].press();
    expect(send).not.toHaveBeenCalled();
    expect(r.model(surfaceId)).toEqual(dataModel);
    r.dispose();
    expect(() => r.apply(inline)).toThrow();
    expect(other.model(surfaceId)).toEqual(dataModel);
    other.dispose();
  });
  it('validates array deletions and notifies once even for unbound data', () => {
    const runtime = createA2uiRuntime();
    runtime.apply({
      version: '1.0',
      createSurface: { ...createSurface, dataModel: { 'x~2': [1, 2] } },
    });
    const changes = vi.fn();
    runtime.subscribe(changes);
    expect(() => runtime.apply(update('/x~2/0', null))).toThrow();
    expect(runtime.model(surfaceId)).toEqual({ 'x~2': [1, 2] });
    expect(changes).not.toHaveBeenCalled();
    runtime.apply(update('/x~02/0', null));
    expect(runtime.model(surfaceId)).toEqual({ 'x~2': [null, 2] });
    expect(changes).toHaveBeenCalledTimes(1);
    runtime.dispose();
  });
  it('keeps a deleted array slot as an explicit null in action context', async () => {
    const send = vi.fn();
    const runtime = createA2uiRuntime({ send });
    runtime.apply({
      version: '1.0',
      createSurface: {
        ...createSurface,
        dataModel,
        components: [
          {
            id: 'root',
            component: 'Button',
            child: 'label',
            action: {
              event: {
                name: 'save',
                context: { item: { '@path': '/list/0' } },
              },
            },
          },
          { id: 'label', component: 'Text', text: 'Save' },
        ],
      },
    });
    runtime.apply(update('/list/0', null));
    await guestRoot(runtime).press();
    expect(send.mock.calls[0][0].action.context).toStrictEqual({ item: null });
    runtime.dispose();
  });
  it('exports sparse model writes as JSON without accepting sparse inputs', () => {
    const runtime = createA2uiRuntime({ allowDataModel: true });
    runtime.apply({
      ...inline,
      createSurface: { ...inline.createSurface, sendDataModel: true },
    });
    runtime.apply(update('/list/4', 'last'));
    const expected = [1, 2, null, null, 'last'];
    expect(runtime.model(surfaceId)?.['list']).toStrictEqual(expected);
    expect(
      runtime.metadata().a2uiRendererDataModel?.surfaces[surfaceId]['list']
    ).toStrictEqual(expected);
    expect(() => runtime.apply(update('/list', new Array(3)))).toThrow();
    // The core accepts index 10000 (an array of length 10001).
    runtime.apply(update('/list/10000', 'boundary'));
    expect(runtime.model(surfaceId)?.['list']).toHaveLength(10001);
    expect(() => runtime.apply(update('/x'.repeat(129), true))).toThrow(
      /limit/
    );
    expect(runtime.model(surfaceId)).not.toHaveProperty('x');
    runtime.dispose();
  });
  it('rejects ambiguous dynamic directives before mutation and keeps literal model values intact', () => {
    const runtime = createA2uiRuntime();
    runtime.apply(inline);
    const before = runtime.surface(surfaceId);
    for (const text of [
      { '@path': '/guest', extra: 1 },
      { '@path': '/guest', '@call': 'formatString', args: { value: 'hidden' } },
      { '@call': 'formatString', args: { value: 'hidden' }, unexpected: 1 },
    ]) {
      expect(() =>
        runtime.apply({
          version: '1.0',
          updateComponents: {
            surfaceId,
            components: [{ id: 'root', component: 'Text', text }],
          },
        })
      ).toThrow();
      expect(runtime.surface(surfaceId)).toBe(before);
      runtime.apply(update('/literal', text));
      expect(runtime.model(surfaceId)?.['literal']).toEqual(text);
    }
    runtime.dispose();
  });
  it('frames bounded JSONL chunks, including EOF, and fails closed', () => {
    const r = createA2uiRuntime();
    const stream = createA2uiStream(r);
    const line = JSON.stringify(inline);
    stream.push(line.slice(0, 10));
    stream.push(line.slice(10) + '\r\n' + JSON.stringify(remove));
    expect(r.surface(surfaceId)).toBeDefined();
    stream.end();
    expect(r.surface(surfaceId)).toBeUndefined();
    expect(() => stream.push(line)).toThrow();
    expect(() => createA2uiStream(r, 4).push('12345')).toThrow();
    expect(() => createA2uiStream(r).push('bad\n' + line + '\n')).toThrow();
    expect(r.surface(surfaceId)).toBeUndefined();
  });
  it('negotiates explicitly and never silently shares a model', () => {
    const r = createA2uiRuntime();
    expect(negotiateA2ui(r.capabilities)).toBe('1.0');
    const legacy = {
      supportedCatalogIds: [
        'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json',
      ],
    };
    expect(negotiateA2ui({ 'v0.9': legacy, 'v0.9.1': legacy })).toBeUndefined();
    expect(
      negotiateA2ui({ '1.0': { supportedCatalogIds: ['other'] } })
    ).toBeUndefined();
    const shared = {
      ...inline,
      createSurface: { ...inline.createSurface, sendDataModel: true },
    };
    expect(() => r.apply(shared)).toThrow();
    const send = vi.fn();
    const allowed = createA2uiRuntime({ send, allowDataModel: true });
    allowed.apply(shared);
    guestRoot(allowed).children[0].edit('Ada');
    expect(send).not.toHaveBeenCalled();
    expect(allowed.metadata()).toEqual({
      a2uiRendererDataModel: {
        version: '1.0',
        surfaces: { [surfaceId]: expect.objectContaining({ guest: 'Ada' }) },
      },
    });
    expect(r.metadata()).toEqual({});
  });
  it('inspects migration hazards without echoing field values', () => {
    const result = inspectA2ui({
      version: 'v0.9',
      updateDataModel: { surfaceId, path: '/secret', value: null },
    });
    expect(result[0].path).toContain('value');
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(
      inspectA2ui({ version: '1.0', updateDataModel: { surfaceId } })
    ).toContainEqual(
      expect.objectContaining({ path: '/updateDataModel/value' })
    );
    const findings = inspectA2ui({
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'title',
            component: 'Text',
            text: { '@path': '/secret', path: 'private' },
          },
        ],
      },
    });
    expect(findings[0]).toMatchObject({
      path: '/updateComponents/components/0/text',
      componentId: 'title',
    });
    expect(JSON.stringify(findings)).not.toMatch(/secret|private/);
  });

  it('throws a rejection that carries the code, path and surface', () => {
    const runtime = createA2uiRuntime();
    runtime.apply({
      version: '1.0',
      createSurface: { surfaceId: 's', catalogId: basicCatalogId },
    });
    let thrown: unknown;
    try {
      runtime.apply({
        version: '1.0',
        updateComponents: {
          surfaceId: 's',
          components: [
            { id: 'root', component: 'Column', children: ['t'] },
            { id: 't', component: 'Text', text: 'x', foo: 1 },
          ],
        },
      });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(A2uiRejection);
    const rejection = thrown as A2uiRejection;
    expect(rejection.code).toBe('VALIDATION_FAILED');
    expect(rejection.path).toBe('/components/1/foo');
    expect(rejection.surfaceId).toBe('s');
    expect(rejection.message).toBe(
      "VALIDATION_FAILED: Validation failed for component 'Text' (t): root: Unrecognized key(s) in object: 'foo'"
    );
  });
});
