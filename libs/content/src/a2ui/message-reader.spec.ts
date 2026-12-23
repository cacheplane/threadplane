import { describe, expect, it } from 'vitest';
import {
  basicCatalogId,
  inspectA2uiMessage,
  type RuntimeOptions,
} from '@threadplane/a2ui';
import { createA2uiMessageReader } from './message-reader.js';

const v = '1.0';
const create = (id = 's', extra: object = {}) => ({
  version: v,
  createSurface: { surfaceId: id, catalogId: basicCatalogId, ...extra },
});
const update = (components: object[], id = 's') => ({
  version: v,
  updateComponents: { surfaceId: id, components },
});
const col = (children: string[]) => ({
  id: 'root',
  component: 'Column',
  children,
});
const text = (id: string) => ({ id, component: 'Text', text: 'x' });
const jsonl = (...frames: object[]) =>
  frames.map((f) => JSON.stringify(f)).join('\n') + '\n';
const withChild = (child: object) =>
  jsonl(create(), update([col(['t']), child]));
const fallbacks: RuntimeOptions = { renderFallbacks: true };
const unknownRoot = jsonl(
  create(),
  update([{ id: 'root', component: 'LineChart' }])
);
const unknownChild = jsonl(
  create(),
  update([col(['c']), { id: 'c', component: 'LineChart' }])
);
const cycle = jsonl(
  create(),
  update([col(['a']), { id: 'a', component: 'Column', children: ['root'] }])
);

/** Finished messages made of surface frames only. */
const messages: [name: string, source: string, options?: RuntimeOptions][] = [
  ['the valid form', jsonl(create(), update([col(['t']), text('t')]))],
  [
    'components sent with createSurface',
    jsonl(create('s', { components: [col(['t']), text('t')] })),
  ],
  ['an unrecognized prop', withChild({ ...text('t'), foo: 1 })],
  [
    'an unrecognized prop in createSurface',
    jsonl(create('s', { components: [col(['t']), { ...text('t'), foo: 1 }] })),
  ],
  ['an unknown type', unknownChild],
  ['a wrong prop type', withChild({ id: 't', component: 'Text', text: 5 })],
  ['a value outside an enum', withChild({ ...text('t'), variant: 'h1' })],
  [
    'an unknown function',
    withChild({
      id: 't',
      component: 'Text',
      text: { '@call': 'nope', args: {} },
    }),
  ],
  ['a component that contains itself', cycle],
  ['an update before its surface exists', jsonl(update([col([])]))],
  ['a second createSurface for one id', jsonl(create(), create())],
  [
    'a catalog the host did not register',
    jsonl(create('s', { catalogId: 'https://example.com/x.json' })),
  ],
  [
    'a frame without the 1.0 version',
    jsonl({ createSurface: { surfaceId: 's', catalogId: basicCatalogId } }),
  ],
  [
    'a surface that shares its model without permission',
    jsonl(create('s', { sendDataModel: true }), update([col([])])),
  ],
  ['a line that is not JSON', jsonl(create()) + '{"updateComponents":\n'],
  [
    'a line over the stream limit',
    withChild({ id: 't', component: 'Text', text: 'x'.repeat(1_100_000) }),
  ],
  ['no message at all', ''],
  [
    'no root',
    jsonl(
      create(),
      update([{ id: 'main', component: 'Column', children: ['t'] }, text('t')])
    ),
  ],
  [
    'a surface created then deleted',
    jsonl(create(), { version: v, deleteSurface: { surfaceId: 's' } }),
  ],
  ['an undefined child', jsonl(create(), update([col(['missing'])]))],
  [
    'an unattached component',
    jsonl(create(), update([col(['t']), text('t'), text('loose')])),
  ],
  [
    'two surfaces with the second refused',
    jsonl(
      create('one'),
      update([col(['t']), text('t')], 'one'),
      create('two'),
      update([col(['t']), { ...text('t'), foo: 1 }], 'two')
    ),
  ],
  ['a root of an unknown type, with fallbacks', unknownRoot, fallbacks],
  ['an unknown type, with fallbacks', unknownChild, fallbacks],
  ['a component that contains itself, with fallbacks', cycle, fallbacks],
];

/** The surfaces the chat publishes for a finished message. */
function read(source: string, options?: RuntimeOptions) {
  const reader = createA2uiMessageReader(options);
  const { store, rejected } = reader.read(source, false);
  const surfaces = rejected
    ? []
    : store.getSnapshot().surfaces.map((s) => s.surfaceId);
  reader.dispose();
  return surfaces;
}

describe('inspectA2uiMessage agrees with the chat reader', () => {
  it.each(messages)('%s', (_name, source, options) => {
    const drawn = read(source, options).length > 0;
    const hasError = inspectA2uiMessage(source, options).some(
      (f) => f.severity === 'error'
    );
    expect(hasError).toBe(!drawn);
  });

  // One surface draws here, so the message-wide comparison above cannot apply.
  it('names the surface the chat leaves out', () => {
    const source = jsonl(
      create('one'),
      update([col(['t']), text('t')], 'one'),
      create('two'),
      update([text('t')], 'two')
    );
    expect(read(source)).toEqual(['one']);
    expect(inspectA2uiMessage(source)).toMatchObject([
      { severity: 'error', code: 'NO_ROOT', surfaceId: 'two' },
    ]);
  });
});
