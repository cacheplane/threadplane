import { describe, expect, it, vi } from 'vitest';
import {
  basicCatalogId,
  inspectA2uiMessage,
  type RuntimeOptions,
} from './index.js';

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
const VALID = [create(), update([col(['t']), text('t')])];

describe('inspectA2uiMessage: rejections', () => {
  it('returns nothing for a message that draws', () => {
    expect(inspectA2uiMessage(jsonl(...VALID))).toEqual([]);
    expect(inspectA2uiMessage(VALID)).toEqual([]);
  });

  it('reports an unrecognized prop with its line, path and component', () => {
    const source = jsonl(
      create(),
      update([col(['t']), { ...text('t'), foo: 1 }])
    );
    expect(inspectA2uiMessage(source)).toEqual([
      {
        severity: 'error',
        code: 'VALIDATION_FAILED',
        line: 2,
        surfaceId: 's',
        path: '/updateComponents/components/1/foo',
        componentId: 't',
        fix: "Validation failed for component 'Text' (t): root: Unrecognized key(s) in object: 'foo'",
      },
    ]);
  });

  it.each([
    [
      'an unknown type',
      update([col(['c']), { id: 'c', component: 'LineChart' }]),
      'VALIDATION_FAILED',
      '/updateComponents/components/1/component',
      'c',
    ],
    [
      'a wrong prop type',
      update([col(['t']), { id: 't', component: 'Text', text: 5 }]),
      'VALIDATION_FAILED',
      '/updateComponents/components/1/text',
      't',
    ],
    [
      'a missing required property',
      update([col(['b']), { id: 'b', component: 'Button', child: 't' }]),
      'VALIDATION_FAILED',
      '/updateComponents/components/1/action',
      'b',
    ],
    [
      'several missing required properties',
      update([col(['b']), { id: 'b', component: 'Button' }]),
      'VALIDATION_FAILED',
      '/updateComponents/components/1',
      'b',
    ],
    [
      'a value outside an enum',
      update([col(['t']), { ...text('t'), variant: 'h1' }]),
      'VALIDATION_FAILED',
      '/updateComponents/components/1/variant',
      't',
    ],
    [
      'an unknown function',
      update([
        col(['t']),
        { id: 't', component: 'Text', text: { '@call': 'nope', args: {} } },
      ]),
      'VALIDATION_FAILED',
      '/updateComponents/components/1/text',
      't',
    ],
    [
      'a component that contains itself',
      update([
        col(['a']),
        { id: 'a', component: 'Column', children: ['root'] },
      ]),
      'RECURSION_LIMIT_EXCEEDED',
      '/',
      undefined,
    ],
  ])('reports %s', (_name, frame, code, path, componentId) => {
    const [finding, ...rest] = inspectA2uiMessage(jsonl(create(), frame));
    expect(rest).toEqual([]);
    expect(finding).toMatchObject({
      severity: 'error',
      code,
      line: 2,
      surfaceId: 's',
      path,
    });
    expect(finding.componentId).toBe(componentId);
  });

  it.each([
    [
      'an update before its surface exists',
      [update([col([])])],
      'INTEGRITY_ERROR',
      1,
    ],
    [
      'a second createSurface for one id',
      [create(), create()],
      'INTEGRITY_ERROR',
      2,
    ],
    [
      'a catalog the host did not register',
      [
        {
          version: v,
          createSurface: {
            surfaceId: 's',
            catalogId: 'https://example.com/x.json',
          },
        },
      ],
      'CATALOG_NOT_FOUND',
      1,
    ],
    [
      'a frame without the 1.0 version',
      [{ createSurface: { surfaceId: 's', catalogId: basicCatalogId } }],
      'INVALID_FRAME',
      1,
    ],
    [
      'a surface that shares its model without permission',
      [create('s', { sendDataModel: true })],
      'INVALID_FRAME',
      1,
    ],
  ])('reports %s', (_name, frames, code, line) => {
    expect(inspectA2uiMessage(jsonl(...frames))).toMatchObject([
      { severity: 'error', code, line },
    ]);
  });

  it('locates a rejection inside the components of createSurface', () => {
    const source = jsonl(
      create('s', { components: [col(['t']), { ...text('t'), foo: 1 }] })
    );
    expect(inspectA2uiMessage(source)).toMatchObject([
      {
        line: 1,
        path: '/createSurface/components/1/foo',
        componentId: 't',
      },
    ]);
  });

  it('accepts a shared model when the host allows it', () => {
    const frames = [create('s', { sendDataModel: true }), update([col([])])];
    expect(inspectA2uiMessage(frames, { allowDataModel: true })).toEqual([]);
  });

  it('reports a line that is not JSON', () => {
    expect(
      inspectA2uiMessage(jsonl(create()) + '{"updateComponents":\n')
    ).toEqual([
      {
        severity: 'error',
        code: 'INVALID_FRAME',
        line: 2,
        path: '/',
        fix: 'The line is not valid JSON.',
      },
    ]);
  });

  it('reports a malformed frame with its surface and only the keys it knows', () => {
    const noValue = {
      version: v,
      updateDataModel: { surfaceId: 's', path: '/name' },
    };
    const mixedPath = {
      version: v,
      callRendererFunction: {
        surfaceId: 's',
        functionCallId: 'a',
        callFunction: {
          catalogId: 'example.tools',
          '@call': 'double',
          args: { n: { '@path': '/n', extra: 1 } },
        },
      },
    };
    const invalid = {
      severity: 'error',
      code: 'INVALID_FRAME',
      line: 2,
      surfaceId: 's',
    };
    expect(inspectA2uiMessage([create(), noValue])).toStrictEqual([
      {
        ...invalid,
        path: '/updateDataModel/value',
        fix: 'Missing value. Supply null for deletion.',
      },
    ]);
    expect(inspectA2uiMessage([create(), mixedPath])).toStrictEqual([
      {
        ...invalid,
        path: '/callRendererFunction/callFunction/args/n',
        fix: 'Use @path alone with a string pointer.',
      },
    ]);
  });

  it('gives no finding a key without a value', () => {
    const mixed = { '@path': '/n', extra: 1 };
    const sources: [unknown[], RuntimeOptions?][] = [
      [[]],
      [[create()]],
      [[create(), create()]],
      [[{ createSurface: { surfaceId: 's' } }]],
      [[create('s', { sendDataModel: true })]],
      [[create(), update([col(['t']), { ...text('t'), foo: 1 }])]],
      [[create(), update([col(['t']), { ...text('t'), text: mixed }])]],
      [
        [
          create(),
          {
            version: v,
            callRendererFunction: {
              functionCallId: 'a',
              callFunction: {
                catalogId: 'example.tools',
                '@call': 'double',
                args: { n: mixed },
              },
            },
          },
        ],
      ],
      [[create(), update([col(['missing']), text('loose')])]],
      [
        [create(), update([{ id: 'root', component: 'LineChart' }])],
        { renderFallbacks: true },
      ],
    ];
    for (const [frames, options] of sources) {
      const findings = inspectA2uiMessage(frames, options);
      expect(findings).not.toEqual([]);
      for (const finding of findings)
        expect(Object.values(finding)).not.toContain(undefined);
    }
  });

  it.each([
    ['a single frame', create()],
    ['undefined', undefined],
  ])('throws for %s in place of a string or an array', (_name, source) => {
    expect(() => inspectA2uiMessage(source as never)).toThrow(
      new TypeError(
        'inspectA2uiMessage expects a string or an array of frames.'
      )
    );
  });

  it('skips the chat marker line and counts lines after it', () => {
    const source =
      '---a2ui_JSON---\n' +
      jsonl(create(), update([col(['t']), { ...text('t'), foo: 1 }]));
    expect(inspectA2uiMessage(source)[0].line).toBe(2);
  });

  it.each([
    ['on its own first line', '---a2ui_JSON---\n'],
    ['after a leading newline', '\n---a2ui_JSON---\n'],
    ['with the first frame on the same line', '---a2ui_JSON---'],
    ['after leading spaces', '  ---a2ui_JSON---\n'],
  ])('strips a marker %s, as the chats do', (_name, prefix) => {
    const bad = update([col(['t']), { ...text('t'), foo: 1 }]);
    expect(inspectA2uiMessage(prefix + jsonl(...VALID))).toEqual([]);
    expect(inspectA2uiMessage(prefix + jsonl(create(), bad))).toMatchObject([
      { code: 'VALIDATION_FAILED', line: 2 },
    ]);
  });

  // Review Focus 1
  it('reads a last line with no newline, CRLF endings and blank lines alike', () => {
    const bad = update([col(['t']), { ...text('t'), foo: 1 }]);
    const lines = [JSON.stringify(create()), JSON.stringify(bad)];
    for (const source of [
      lines.join('\n'),
      lines.join('\r\n') + '\r\n',
      lines.join('\n\n\n'),
    ])
      expect(inspectA2uiMessage(source)).toMatchObject([
        { code: 'VALIDATION_FAILED', line: 2 },
      ]);
    expect(inspectA2uiMessage(jsonl(...VALID).trimEnd())).toEqual([]);
  });

  // Review Focus 2
  it('reports a line over the stream limit', () => {
    const huge = JSON.stringify(
      update([
        col(['t']),
        { id: 't', component: 'Text', text: 'x'.repeat(1_100_000) },
      ])
    );
    expect(inspectA2uiMessage(jsonl(create()) + huge + '\n')).toMatchObject([
      {
        severity: 'error',
        code: 'INVALID_FRAME',
        line: 2,
        fix: 'A2UI line limit exceeded',
      },
    ]);
  });

  // Review Focus 3
  it('returns only the rejection when a later surface is refused', () => {
    const frames = [
      create('one'),
      update([col(['t']), text('t'), text('loose')], 'one'),
      create('two'),
      update([col(['t']), { ...text('t'), foo: 1 }], 'two'),
    ];
    expect(inspectA2uiMessage(frames)).toMatchObject([
      { code: 'VALIDATION_FAILED', line: 4, surfaceId: 'two' },
    ]);
    expect(inspectA2uiMessage(frames)).toHaveLength(1);
  });

  it('sends nothing', () => {
    const send = vi.fn();
    inspectA2uiMessage(
      jsonl(
        create(),
        update([col(['c']), { id: 'c', component: 'LineChart' }])
      ),
      { send }
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('evaluates the catalog functions a drawn component binds, and sends nothing', () => {
    const send = vi.fn();
    const greet = vi.fn(() => 'Hello');
    const catalogId = 'example.booking';
    const catalog = {
      protocolVersion: '1.0',
      catalogId,
      components: {},
      functions: {
        greet: {
          type: 'object',
          returnType: 'string',
          properties: {
            '@call': { const: 'greet' },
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
    const bound = {
      id: 't',
      component: 'Text',
      text: { catalogId, '@call': 'greet', args: { guest: 'Ada' } },
    };
    expect(
      inspectA2uiMessage([create(), update([col(['t']), bound])], {
        send,
        catalogs: [catalog],
        catalogFunctions: { [catalogId]: { greet } },
      })
    ).toEqual([]);
    expect(greet).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('warns about function calls and responses without running them', () => {
    const send = vi.fn();
    const run = vi.fn(() => 6);
    const call = {
      version: v,
      callRendererFunction: {
        functionCallId: 'good',
        callFunction: {
          catalogId: 'example.tools',
          '@call': 'double',
          args: { n: 3 },
        },
      },
    };
    const response = {
      version: v,
      agentFunctionResponse: { functionCallId: 'unasked', value: 6 },
    };
    const findings = inspectA2uiMessage(jsonl(...VALID, call, response), {
      send,
      rendererFunctions: [
        {
          catalogId: 'example.tools',
          name: 'double',
          allowedCallers: 'rendererOrAgent',
          acceptArgs: (value) => typeof value['n'] === 'number',
          acceptResult: (value) => typeof value === 'number',
          run,
        },
      ],
    });
    expect(findings).toEqual(
      [3, 4].map((line) => ({
        severity: 'warning',
        code: 'FUNCTION_CALL_IGNORED',
        line,
        path: '/',
        fix: `Line ${line} is a function call or response. A chat message never runs these, so the frame is ignored.`,
      }))
    );
    expect(run).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('inspectA2uiMessage: end state', () => {
  const end = (
    code: string,
    severity: 'error' | 'warning',
    fix: string,
    extra: object = {}
  ) => ({
    severity,
    code,
    path: '/',
    fix,
    ...extra,
  });

  it('reports a message that leaves no surface', () => {
    const none = end(
      'NO_SURFACE',
      'error',
      'The message leaves no surface, so nothing is drawn.'
    );
    expect(inspectA2uiMessage('')).toEqual([none]);
    expect(
      inspectA2uiMessage([
        create(),
        { version: v, deleteSurface: { surfaceId: 's' } },
      ])
    ).toEqual([none]);
  });

  it('reports a surface without a root', () => {
    expect(
      inspectA2uiMessage([
        create(),
        update([
          { id: 'main', component: 'Column', children: ['t'] },
          text('t'),
        ]),
      ])
    ).toEqual([
      end(
        'NO_ROOT',
        'error',
        'Surface "s" has no component with the id "root", so nothing is drawn.',
        { surfaceId: 's' }
      ),
    ]);
  });

  it('names the type of a root no catalog defines', () => {
    const frames = [create(), update([{ id: 'root', component: 'LineChart' }])];
    expect(inspectA2uiMessage(frames, { renderFallbacks: true })).toEqual([
      end(
        'UNKNOWN_COMPONENT_TYPE',
        'error',
        '"root" has the type "LineChart", which no registered catalog defines, so nothing is drawn.',
        { surfaceId: 's', componentId: 'root' }
      ),
    ]);
    expect(inspectA2uiMessage(frames)).toMatchObject([
      { severity: 'error', code: 'VALIDATION_FAILED', line: 2 },
    ]);
  });

  it('reports a child no message defines, once', () => {
    expect(
      inspectA2uiMessage([create(), update([col(['t', 'missing']), text('t')])])
    ).toEqual([
      end(
        'UNDEFINED_CHILD',
        'warning',
        '"root" refers to "missing", which no message defines.',
        { surfaceId: 's', componentId: 'root' }
      ),
    ]);
    const button = {
      id: 'b',
      component: 'Button',
      child: 'lbl',
      action: { event: { name: 'go' } },
    };
    expect(
      inspectA2uiMessage([create(), update([col(['b']), button])])
    ).toMatchObject([
      {
        code: 'UNDEFINED_CHILD',
        componentId: 'b',
        fix: '"b" refers to "lbl", which no message defines.',
      },
    ]);
  });

  it('reports every undefined child of one component, in child order', () => {
    expect(
      inspectA2uiMessage([create(), update([col(['a', 'b'])])])
    ).toMatchObject([
      {
        code: 'UNDEFINED_CHILD',
        componentId: 'root',
        fix: '"root" refers to "a", which no message defines.',
      },
      {
        code: 'UNDEFINED_CHILD',
        componentId: 'root',
        fix: '"root" refers to "b", which no message defines.',
      },
    ]);
  });

  it('reports an undefined child once however many list rows name it', () => {
    expect(
      inspectA2uiMessage([
        create(),
        update([
          {
            id: 'root',
            component: 'List',
            children: { path: '/items', componentId: 'row' },
          },
          { id: 'row', component: 'Row', children: ['gone'] },
        ]),
        {
          version: v,
          updateDataModel: {
            surfaceId: 's',
            path: '/items',
            value: ['one', 'two', 'three'],
          },
        },
      ])
    ).toEqual([
      end(
        'UNDEFINED_CHILD',
        'warning',
        '"row" refers to "gone", which no message defines.',
        { surfaceId: 's', componentId: 'row' }
      ),
    ]);
  });

  it('lists function-call warnings before end-state findings', () => {
    expect(
      inspectA2uiMessage([
        create(),
        update([col(['t']), text('t'), text('loose')]),
        {
          version: v,
          agentFunctionResponse: { functionCallId: 'unasked', value: 6 },
        },
      ])
    ).toMatchObject([
      { code: 'FUNCTION_CALL_IGNORED', line: 3 },
      { code: 'UNATTACHED_COMPONENT', componentId: 'loose' },
    ]);
  });

  it('judges attachment by the latest definition', () => {
    expect(
      inspectA2uiMessage([
        create(),
        update([col(['t', 'u']), text('t'), text('u')]),
        update([col(['t'])]),
      ])
    ).toMatchObject([{ code: 'UNATTACHED_COMPONENT', componentId: 'u' }]);
  });

  it('reports placeholders when the host renders fallbacks', () => {
    const options = { renderFallbacks: true };
    expect(
      inspectA2uiMessage(
        [create(), update([col(['c']), { id: 'c', component: 'LineChart' }])],
        options
      )
    ).toEqual([
      end(
        'UNKNOWN_COMPONENT_TYPE',
        'warning',
        '"c" has the type "LineChart", which no registered catalog defines. A placeholder is drawn.',
        { surfaceId: 's', componentId: 'c' }
      ),
    ]);
    expect(
      inspectA2uiMessage(
        [
          create(),
          update([
            col(['a']),
            { id: 'a', component: 'Column', children: ['root'] },
          ]),
        ],
        options
      )
    ).toEqual([
      end(
        'CYCLIC_REFERENCE',
        'warning',
        '"root" contains itself. A placeholder is drawn.',
        { surfaceId: 's', componentId: 'root' }
      ),
    ]);
  });

  it('reports a component nothing refers to', () => {
    expect(
      inspectA2uiMessage([
        create(),
        update([col(['t']), text('t'), text('loose')]),
      ])
    ).toEqual([
      end(
        'UNATTACHED_COMPONENT',
        'warning',
        '"loose" is not attached to "root", so it is never drawn.',
        { surfaceId: 's', componentId: 'loose' }
      ),
    ]);
  });

  it('accepts what is normal', () => {
    // components sent with createSurface
    expect(
      inspectA2uiMessage([create('s', { components: [col(['t']), text('t')] })])
    ).toEqual([]);
    // bindings with no data behind them
    expect(
      inspectA2uiMessage([
        create(),
        update([
          col(['t', 'f']),
          { id: 't', component: 'Text', text: { '@path': '/nothing' } },
          {
            id: 'f',
            component: 'TextField',
            label: 'L',
            value: { '@path': '/v' },
          },
        ]),
      ])
    ).toEqual([]);
  });

  it('checks each live surface on its own', () => {
    const findings = inspectA2uiMessage([
      create('one'),
      update([col(['t']), text('t')], 'one'),
      create('two'),
      update([text('t')], 'two'),
    ]);
    expect(findings).toMatchObject([{ code: 'NO_ROOT', surfaceId: 'two' }]);
  });

  it('counts a list template as attached when its list has no items', () => {
    expect(
      inspectA2uiMessage([
        create(),
        update([
          {
            id: 'root',
            component: 'List',
            children: { path: '/items', componentId: 'row' },
          },
          { id: 'row', component: 'Row', children: ['line'] },
          text('line'),
        ]),
      ])
    ).toEqual([]);
  });

  it('reports an undefined list template only once the list has an item', () => {
    const frames = [
      create(),
      update([
        {
          id: 'root',
          component: 'List',
          children: { path: '/items', componentId: 'row' },
        },
      ]),
    ];
    // A known limit: an empty list has no node for the missing template.
    expect(inspectA2uiMessage(frames)).toEqual([]);
    const item = {
      version: v,
      updateDataModel: { surfaceId: 's', path: '/items', value: ['one'] },
    };
    expect(inspectA2uiMessage([...frames, item])).toMatchObject([
      { code: 'UNDEFINED_CHILD', componentId: 'root' },
    ]);
  });

  it('honours a custom catalog', () => {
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
    const frames = [
      {
        version: v,
        createSurface: {
          surfaceId: 's',
          catalogId,
          components: [
            { ...col(['badge']), '@catalogId': basicCatalogId },
            { id: 'badge', component: 'Badge', title: 'Hi' },
          ],
        },
      },
    ];
    expect(inspectA2uiMessage(frames, { catalogs: [catalog] })).toEqual([]);
    expect(inspectA2uiMessage(frames)).toMatchObject([
      { severity: 'error', code: 'CATALOG_NOT_FOUND' },
    ]);
    expect(inspectA2uiMessage(frames)).toHaveLength(1);
  });
});
