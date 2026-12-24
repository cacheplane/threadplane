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
const remove = (id = 's') => ({
  version: v,
  deleteSurface: { surfaceId: id },
});
/** A frame, or a raw line for text that is not JSON. */
type Line = object | string;
const jsonl = (lines: Line[]) =>
  lines
    .map((l) => (typeof l === 'string' ? l : JSON.stringify(l)) + '\n')
    .join('');
const VALID = [create(), update([col(['t']), text('t')])];
const withChild = (child: object) => [create(), update([col(['t']), child])];
const fallbacks: RuntimeOptions = { renderFallbacks: true };
const unknownRoot = [
  create(),
  update([{ id: 'root', component: 'LineChart' }]),
];
const unknownChild = [
  create(),
  update([col(['c']), { id: 'c', component: 'LineChart' }]),
];
const cycle = [
  create(),
  update([col(['a']), { id: 'a', component: 'Column', children: ['root'] }]),
];

const call = (name: string) => ({
  version: v,
  callRendererFunction: {
    functionCallId: 'call',
    callFunction: {
      catalogId: 'example.tools',
      '@call': name,
      args: { n: 3 },
    },
  },
});
const functions: RuntimeOptions = {
  rendererFunctions: [
    {
      catalogId: 'example.tools',
      name: 'double',
      allowedCallers: 'rendererOrAgent',
      acceptArgs: (value) => typeof value['n'] === 'number',
      acceptResult: (value) => typeof value === 'number',
      run: () => 6,
    },
  ],
};

type Row = [name: string, lines: Line[], options?: RuntimeOptions];

/** Valid surfaces followed by a function frame, which a chat message ignores. */
const functionFrames: Row[] = [
  ['a call to a registered function', [...VALID, call('double')], functions],
  ['a call to an unregistered function', [...VALID, call('nope')], functions],
  [
    'a function response',
    [
      ...VALID,
      {
        version: v,
        agentFunctionResponse: { functionCallId: 'unasked', value: 6 },
      },
    ],
    functions,
  ],
];

const messages: Row[] = [
  ['the valid form', VALID],
  [
    'components sent with createSurface',
    [create('s', { components: [col(['t']), text('t')] })],
  ],
  ['an unrecognized prop', withChild({ ...text('t'), foo: 1 })],
  [
    'an unrecognized prop in createSurface',
    [create('s', { components: [col(['t']), { ...text('t'), foo: 1 }] })],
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
  ['an update before its surface exists', [update([col([])])]],
  ['a second createSurface for one id', [create(), create()]],
  [
    'a catalog the host did not register',
    [create('s', { catalogId: 'https://example.com/x.json' })],
  ],
  [
    'a frame without the 1.0 version',
    [{ createSurface: { surfaceId: 's', catalogId: basicCatalogId } }],
  ],
  [
    'a surface that shares its model without permission',
    [create('s', { sendDataModel: true }), update([col([])])],
  ],
  ['a line that is not JSON', [create(), '{"updateComponents":']],
  [
    'a line over the stream limit',
    withChild({ id: 't', component: 'Text', text: 'x'.repeat(1_100_000) }),
  ],
  ['no message at all', []],
  [
    'no root',
    [
      create(),
      update([{ id: 'main', component: 'Column', children: ['t'] }, text('t')]),
    ],
  ],
  ['a surface created then deleted', [create(), remove()]],
  ['an undefined child', [create(), update([col(['missing'])])]],
  [
    'an unattached component',
    [create(), update([col(['t']), text('t'), text('loose')])],
  ],
  [
    'two surfaces with the second refused',
    [
      create('one'),
      update([col(['t']), text('t')], 'one'),
      create('two'),
      update([col(['t']), { ...text('t'), foo: 1 }], 'two'),
    ],
  ],
  [
    'two surfaces with the second missing its root',
    [
      create('one'),
      update([col(['t']), text('t')], 'one'),
      create('two'),
      update([text('t')], 'two'),
    ],
  ],
  ['a root of an unknown type, with fallbacks', unknownRoot, fallbacks],
  ['an unknown type, with fallbacks', unknownChild, fallbacks],
  ['a component that contains itself, with fallbacks', cycle, fallbacks],
  ...functionFrames,
];

/** What the chat does with a finished message. */
function read(lines: Line[], options?: RuntimeOptions) {
  const reader = createA2uiMessageReader(options);
  const { store, rejected } = reader.read(jsonl(lines), false);
  const drawn = store.getSnapshot().surfaces.map((s) => s.surfaceId);
  reader.dispose();
  return { drawn, rejected };
}

/** The surfaces the frames create and do not delete. */
function liveSurfaces(lines: Line[]) {
  const live = new Set<string>();
  for (const line of lines) {
    if (typeof line === 'string') continue;
    const frame = line as {
      createSurface?: { surfaceId: string };
      deleteSurface?: { surfaceId: string };
    };
    if (frame.createSurface) live.add(frame.createSurface.surfaceId);
    if (frame.deleteSurface) live.delete(frame.deleteSurface.surfaceId);
  }
  return [...live];
}

describe('inspectA2uiMessage agrees with the chat reader', () => {
  it.each(messages)('%s', (_name, lines, options) => {
    const { drawn, rejected } = read(lines, options);
    const findings = inspectA2uiMessage(jsonl(lines), options);
    const errors = findings.filter((f) => f.severity === 'error');
    const refused =
      findings.length === 1 &&
      errors.length === 1 &&
      errors[0].line !== undefined;
    expect(refused).toBe(rejected);
    if (rejected) return;

    const live = liveSurfaces(lines);
    if (!live.length) {
      expect(drawn).toEqual([]);
      expect(errors.map((f) => f.code)).toEqual(['NO_SURFACE']);
      return;
    }
    // Every live surface is either drawn or named by an error, never both.
    const undrawn = errors.map((f) => f.surfaceId);
    expect(drawn.filter((id) => undrawn.includes(id))).toEqual([]);
    expect(new Set([...drawn, ...undrawn])).toEqual(new Set(live));
  });

  it.each(functionFrames)(
    'draws and only warns for %s',
    (_n, lines, options) => {
      expect(read(lines, options)).toEqual({ drawn: ['s'], rejected: false });
      expect(inspectA2uiMessage(jsonl(lines), options)).toMatchObject([
        { severity: 'warning', code: 'FUNCTION_CALL_IGNORED', line: 3 },
      ]);
    }
  );
});
