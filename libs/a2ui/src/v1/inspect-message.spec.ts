import { describe, expect, it, vi } from 'vitest';
import { basicCatalogId, inspectA2uiMessage } from './index.js';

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

  it('sends nothing and runs no host function', () => {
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
        code: 'FUNCTION_CALL_NOT_CHECKED',
        line,
        path: '/',
        fix: `Line ${line} is a function call or response. Inspection does not run it, so its outcome is not checked.`,
      }))
    );
    expect(run).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
