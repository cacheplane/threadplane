import { describe, expect, it, vi } from 'vitest';
import {
  a2uiMarker,
  classifyMessageContent,
  renderableSpec,
} from './index.js';

const spec = JSON.stringify({
  root: 'card',
  elements: { card: { type: 'Card', props: {} } },
});
const candidate = { kind: 'json-render', settled: false };
const settled = { kind: 'json-render', settled: true };
const markdown = { kind: 'markdown' };
const pending = { kind: 'pending' };

describe('renderableSpec', () => {
  it('accepts a root that names an own element with a string type', () => {
    expect(renderableSpec(JSON.parse(spec))).toBe(true);
    expect(
      renderableSpec({ root: 'a', elements: { a: { type: 'Text' }, b: 1 } })
    ).toBe(true);
  });

  it.each([
    ['null', null],
    ['a string', spec],
    ['an array', [{ root: 'a', elements: { a: { type: 'Text' } } }]],
    ['no root', { elements: { a: { type: 'Text' } } }],
    ['a numeric root', { root: 1, elements: { 1: { type: 'Text' } } }],
    ['no elements', { root: 'a' }],
    ['array elements', { root: '0', elements: [{ type: 'Text' }] }],
    ['a root that names nothing', { root: 'a', elements: {} }],
    ['an inherited root key', { root: 'toString', elements: {} }],
    ['a root element that is not an object', { root: 'a', elements: { a: 'Text' } }],
    ['a root element that is an array', { root: 'a', elements: { a: ['Text'] } }],
    ['a root element without a type', { root: 'a', elements: { a: {} } }],
    ['a root element with a non-string type', { root: 'a', elements: { a: { type: 1 } } }],
    [
      'an inherited root',
      Object.assign(Object.create({ root: 'a' }), {
        elements: { a: { type: 'Text' } },
      }),
    ],
    [
      'inherited elements',
      Object.assign(Object.create({ elements: { a: { type: 'Text' } } }), {
        root: 'a',
      }),
    ],
    [
      'an inherited element',
      { root: 'a', elements: Object.create({ a: { type: 'Text' } }) },
    ],
    ['a Map', new Map([['root', 'a']])],
  ] as const)('refuses %s', (_name, value) => {
    expect(renderableSpec(value)).toBe(false);
  });
});

describe('classifyMessageContent', () => {
  it('exports the A2UI marker as a function result', () => {
    expect(a2uiMarker()).toBe('---a2ui_JSON---');
  });

  it.each([
    ['', pending, markdown],
    [' \n\t ', pending, markdown],
    // A brace alone, a truncated spec and a spec followed by prose do not
    // parse: they stay candidates for the framework's partial parser.
    ['{', candidate, candidate],
    ['{ \n', candidate, candidate],
    ['{"root"', candidate, candidate],
    ['{"root":"card","elements":{"card":{"type":"Ca', candidate, candidate],
    [`${spec} trailing`, candidate, candidate],
    [`${spec}\n\nHere it is.`, candidate, candidate],
    // Parsed JSON is decided by renderableSpec.
    ['{}', candidate, markdown],
    ['{ }', candidate, markdown],
    ['{"answer":42}', candidate, markdown],
    [`\n  ${spec}\n`, candidate, settled],
    [`\r\n\t${spec}`, candidate, settled],
    ['{"root":"card","elements":{}}', candidate, markdown],
    ['{"root":1,"elements":{"1":{}}}', candidate, markdown],
    ['{"root":"card","elements":["card"]}', candidate, markdown],
    ['{"root":"toString","elements":{}}', candidate, markdown],
    ['{"root":"card","elements":{"card":{}}}', candidate, markdown],
    ['{"root":"card","elements":{"card":"Card"}}', candidate, markdown],
    // Anything but a key or a closing brace after the brace is prose at once.
    ['{name} said', markdown, markdown],
    ['{ name', markdown, markdown],
    ['{\n1', markdown, markdown],
    ['{{', markdown, markdown],
    ['{\u00a0"root"', markdown, markdown],
    // Only JSON whitespace may come before the brace.
    [`\u00a0${spec}`, markdown, markdown],
    [`\f${spec}`, markdown, markdown],
    ['---a2ui_JSON---{"a":1}', { kind: 'a2ui', source: '{"a":1}' }, { kind: 'a2ui', source: '{"a":1}' }],
    ['\n ---a2ui_JSON---\n[]', { kind: 'a2ui', source: '\n[]' }, { kind: 'a2ui', source: '\n[]' }],
    ['---a2ui_JSON---', { kind: 'a2ui', source: '' }, { kind: 'a2ui', source: '' }],
    ['-', pending, markdown],
    ['---', pending, markdown],
    ['  ---a2ui_JSON--', pending, markdown],
    ['---\n', markdown, markdown],
    ['--- ', markdown, markdown],
    ['---A2UI', markdown, markdown],
    ['- item', markdown, markdown],
    ['Hello {', markdown, markdown],
    ['[1,2]', markdown, markdown],
  ] as const)('classifies %j', (content, streaming, complete) => {
    expect(classifyMessageContent(content, 'streaming')).toEqual(streaming);
    expect(classifyMessageContent(content, 'complete')).toEqual(complete);
  });

  it.each([128, 3000, 1000000])(
    'treats JSON nested %i levels past its first as text that does not parse, and does not parse it',
    (levels) => {
      const nest = '['.repeat(levels) + ']'.repeat(levels);
      const within = `{"answer":${'['.repeat(127)}${']'.repeat(127)}}`;
      const parse = vi.spyOn(JSON, 'parse');
      try {
        for (const content of [
          `{"answer":${nest}}`,
          `{"root":"card","elements":{"card":{"type":"Card","props":{"x":${nest}}}}}`,
        ]) {
          expect(classifyMessageContent(content, 'streaming')).toEqual(candidate);
          expect(classifyMessageContent(content, 'complete')).toEqual(candidate);
        }
        expect(parse).not.toHaveBeenCalled();
        expect(classifyMessageContent(within, 'complete')).toEqual(markdown);
      } finally {
        parse.mockRestore();
      }
    }
  );

  it('returns frozen results', () => {
    expect(Object.isFrozen(classifyMessageContent('x', 'complete'))).toBe(true);
    expect(Object.isFrozen(classifyMessageContent('{', 'complete'))).toBe(true);
    expect(
      Object.isFrozen(classifyMessageContent('---a2ui_JSON---x', 'streaming'))
    ).toBe(true);
  });
});
