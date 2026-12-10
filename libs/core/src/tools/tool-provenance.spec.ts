import { describe, expect, it } from 'vitest';
import type { PlainValue } from '../contracts/tool.js';
import type { ToolExecutionResult } from './execution-context.js';
import {
  canonicalInvocation,
  captureAcquisition,
  captureSettlement,
  decodeResult,
  encodeResult,
} from './tool-provenance.js';

// Apps persist these strings in their ToolExecutionStore, and both runtimes
// must agree on them. The snapshots are the format: a change here breaks every
// existing store and the LangGraph/AG-UI pairing.
const sparse: PlainValue[] = [1];
sparse[3] = 2;
const values: readonly PlainValue[] = [
  undefined,
  null,
  '',
  'text',
  true,
  false,
  0,
  -0,
  1.5,
  NaN,
  Infinity,
  -Infinity,
  [],
  {},
  [1, [2, [3, { a: -0 }]], { z: NaN, a: [undefined] }],
  { b: 1, a: { d: [null, true], c: 'x' } },
  { __proto__: null, constructor: 'c', toString: 's' } as PlainValue,
  sparse,
];

describe('tool provenance', () => {
  it('writes a versioned invocation string for every plain value', () => {
    expect(values.map((value) => canonicalInvocation('tool', value)))
      .toMatchInlineSnapshot(`
        [
          "["threadplane-tool-invocation",1,"tool",["undefined"]]",
          "["threadplane-tool-invocation",1,"tool",["null"]]",
          "["threadplane-tool-invocation",1,"tool",["string",""]]",
          "["threadplane-tool-invocation",1,"tool",["string","text"]]",
          "["threadplane-tool-invocation",1,"tool",["boolean",true]]",
          "["threadplane-tool-invocation",1,"tool",["boolean",false]]",
          "["threadplane-tool-invocation",1,"tool",["number",0]]",
          "["threadplane-tool-invocation",1,"tool",["number","-0"]]",
          "["threadplane-tool-invocation",1,"tool",["number",1.5]]",
          "["threadplane-tool-invocation",1,"tool",["number","NaN"]]",
          "["threadplane-tool-invocation",1,"tool",["number","+Infinity"]]",
          "["threadplane-tool-invocation",1,"tool",["number","-Infinity"]]",
          "["threadplane-tool-invocation",1,"tool",["array",0,[]]]",
          "["threadplane-tool-invocation",1,"tool",["object",[]]]",
          "["threadplane-tool-invocation",1,"tool",["array",3,[[0,["number",1]],[1,["array",2,[[0,["number",2]],[1,["array",2,[[0,["number",3]],[1,["object",[["a",["number","-0"]]]]]]]]]]],[2,["object",[["a",["array",1,[[0,["undefined"]]]]],["z",["number","NaN"]]]]]]]]",
          "["threadplane-tool-invocation",1,"tool",["object",[["a",["object",[["c",["string","x"]],["d",["array",2,[[0,["null"]],[1,["boolean",true]]]]]]]],["b",["number",1]]]]]",
          "["threadplane-tool-invocation",1,"tool",["object",[["constructor",["string","c"]],["toString",["string","s"]]]]]",
          "["threadplane-tool-invocation",1,"tool",["array",4,[[0,["number",1]],[3,["number",2]]]]]",
        ]
      `);
  });

  it('ignores key order and keeps -0, NaN and holes apart', () => {
    expect(canonicalInvocation('t', { b: 1, a: 2 })).toBe(
      canonicalInvocation('t', { a: 2, b: 1 })
    );
    expect(canonicalInvocation('t', -0)).not.toBe(canonicalInvocation('t', 0));
    expect(canonicalInvocation('t', sparse)).not.toBe(
      canonicalInvocation('t', [1, undefined, undefined, 2])
    );
  });

  it('encodes only results that survive JSON exactly, and decodes them back', () => {
    const encoded = values.flatMap((value, index) =>
      ([{ ok: true, value }, { ok: false, error: String(index) }] as ToolExecutionResult[]).map(
        encodeResult
      )
    );
    expect(encoded).toMatchInlineSnapshot(`
      [
        null,
        "{"ok":false,"error":"0"}",
        "{"ok":true,"value":null}",
        "{"ok":false,"error":"1"}",
        "{"ok":true,"value":""}",
        "{"ok":false,"error":"2"}",
        "{"ok":true,"value":"text"}",
        "{"ok":false,"error":"3"}",
        "{"ok":true,"value":true}",
        "{"ok":false,"error":"4"}",
        "{"ok":true,"value":false}",
        "{"ok":false,"error":"5"}",
        "{"ok":true,"value":0}",
        "{"ok":false,"error":"6"}",
        null,
        "{"ok":false,"error":"7"}",
        "{"ok":true,"value":1.5}",
        "{"ok":false,"error":"8"}",
        null,
        "{"ok":false,"error":"9"}",
        null,
        "{"ok":false,"error":"10"}",
        null,
        "{"ok":false,"error":"11"}",
        "{"ok":true,"value":[]}",
        "{"ok":false,"error":"12"}",
        "{"ok":true,"value":{}}",
        "{"ok":false,"error":"13"}",
        null,
        "{"ok":false,"error":"14"}",
        "{"ok":true,"value":{"b":1,"a":{"d":[null,true],"c":"x"}}}",
        "{"ok":false,"error":"15"}",
        "{"ok":true,"value":{"constructor":"c","toString":"s"}}",
        "{"ok":false,"error":"16"}",
        null,
        "{"ok":false,"error":"17"}",
      ]
    `);
    for (const text of encoded) {
      if (text === null) continue;
      const decoded = decodeResult(text);
      expect(decoded).toBeDefined();
      if (decoded) expect(encodeResult(decoded)).toBe(text);
    }
  });

  it('decodes only a well-formed envelope', () => {
    for (const text of [
      undefined,
      'not json',
      '[]',
      '{"ok":true}',
      '{"ok":true,"value":1,"extra":2}',
      '{"ok":false,"error":1}',
      '{"ok":"yes","value":1}',
    ])
      expect(decodeResult(text)).toBeUndefined();
  });

  it('captures an acquisition from untrusted provider fields', () => {
    expect(
      [
        { status: 'acquired', token: 'owner' },
        { status: 'acquired', token: '' },
        { status: 'complete', result: '{"ok":true,"value":{"b":1,"a":[2]}}' },
        { status: 'complete', result: '{"ok":false,"error":"no"}' },
        { status: 'complete', result: '{"ok":true}' },
        { status: 'complete', result: 'not json' },
        { status: 'conflict' },
        { status: 'unavailable' },
        { status: 'executing' },
        null,
        'acquired',
        {
          get status(): string {
            throw new Error('provider');
          },
        },
      ].map(captureAcquisition)
    ).toMatchInlineSnapshot(`
      [
        {
          "status": "acquired",
          "token": "owner",
        },
        {
          "status": "unavailable",
        },
        {
          "result": {
            "ok": true,
            "value": {
              "a": [
                2,
              ],
              "b": 1,
            },
          },
          "status": "complete",
        },
        {
          "result": {
            "error": "no",
            "ok": false,
          },
          "status": "complete",
        },
        {
          "status": "unavailable",
        },
        {
          "status": "unavailable",
        },
        {
          "status": "conflict",
        },
        {
          "status": "unavailable",
        },
        {
          "status": "unavailable",
        },
        {
          "status": "unavailable",
        },
        {
          "status": "unavailable",
        },
        {
          "status": "unavailable",
        },
      ]
    `);
  });

  it('accepts only the accepted settlement', () => {
    expect(
      ['accepted', 'rejected', undefined, true].map(captureSettlement)
    ).toEqual([true, false, false, false]);
  });
});
