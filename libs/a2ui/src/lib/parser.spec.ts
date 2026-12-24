import { it, expect } from 'vitest';
import {
  createA2uiMessageParser,
  createA2uiRuntime,
  A2UI_WIRE_VERSION,
} from '../index.js';
it('frames split JSONL, inline surfaces and an unterminated last line', () => {
  const frame = {
    version: A2UI_WIRE_VERSION,
    createSurface: { surfaceId: 'one' },
  };
  const json = JSON.stringify(frame);
  const reader = createA2uiMessageParser();
  expect(reader.push(json.slice(0, 5))).toEqual([]);
  expect(reader.push(json.slice(5) + '\n' + json)).toEqual([frame]);
  expect(reader.end()).toEqual([frame]);
});
it.each(['v0.9', 'v0.9.1', '0.9', undefined])(
  'rejects version %s before creating state',
  (version) => {
    const runtime = createA2uiRuntime();
    const reader = createA2uiMessageParser();
    const frame = { version, createSurface: { surfaceId: 'old' } };
    expect(() => reader.push(JSON.stringify(frame) + '\n')).toThrow();
    expect(() => reader.end()).toThrow();
    expect(() => runtime.apply(frame)).toThrow();
    expect(runtime.surface('old')).toBeUndefined();
    runtime.dispose();
  }
);
