import { describe, expect, it } from 'vitest';
import { createJsonDepthGuard, withinJsonDepth } from './index.js';

const arrays = (levels: number) => '['.repeat(levels) + ']'.repeat(levels);

describe('createJsonDepthGuard', () => {
  it('accepts 128 levels and stops at the bracket that opens the next one', () => {
    const accepted = arrays(128);
    expect(createJsonDepthGuard()(accepted)).toBe(accepted.length);
    expect(createJsonDepthGuard()(arrays(129))).toBe(128);
    // Objects and arrays count alike.
    const mixed = '{"a":['.repeat(64);
    expect(createJsonDepthGuard()(mixed)).toBe(mixed.length);
    expect(createJsonDepthGuard()(mixed + '{')).toBe(mixed.length);
  });

  it('counts open levels, not brackets', () => {
    const wide = '[' + '[{}],'.repeat(1000) + '0]';
    expect(createJsonDepthGuard()(wide)).toBe(wide.length);
  });

  it.each([
    ['brackets in a string', `"${'['.repeat(500)}"`],
    ['brackets in a key', `{"${'{'.repeat(500)}":1}`],
    ['brackets after an escaped quote', `"\\"${'['.repeat(500)}"`],
    ['brackets after an escaped backslash and quote', `"\\\\\\"${'['.repeat(500)}"`],
    ['brackets after a Unicode escape', `"\\u0022${'['.repeat(500)}"`],
  ])('ignores %s, whole and in every two-chunk split', (_name, text) => {
    expect(JSON.parse(text)).toBeDefined();
    expect(createJsonDepthGuard()(text)).toBe(text.length);
    for (let at = 0; at <= 12; at++) {
      const guard = createJsonDepthGuard();
      expect(guard(text.slice(0, at))).toBe(at);
      expect(guard(text.slice(at))).toBe(text.length - at);
    }
  });

  it('counts again after a string that ends in an escaped backslash', () => {
    const text = '"\\\\"' + '['.repeat(129);
    expect(createJsonDepthGuard()(text)).toBe(text.length - 1);
  });

  it('finds the same bracket however the text is split', () => {
    const text = `{"a\\"[":"]\\\\","b":${'[{"[":'.repeat(80)}`;
    const whole = createJsonDepthGuard()(text);
    expect(whole).toBeLessThan(text.length);
    for (const size of [1, 2, 3, 7, 64]) {
      const guard = createJsonDepthGuard();
      let read = 0;
      for (let at = 0; at < text.length; at += size) {
        const chunk = text.slice(at, at + size);
        const safe = guard(chunk);
        read += safe;
        if (safe < chunk.length) break;
      }
      expect(read).toBe(whole);
    }
  });

  it('accepts nothing more once it has stopped', () => {
    const guard = createJsonDepthGuard();
    guard(arrays(129));
    expect(guard(']')).toBe(0);
    expect(guard('')).toBe(0);
  });
});

describe('withinJsonDepth', () => {
  it('draws the line where the guard does', () => {
    for (const text of [
      arrays(128),
      arrays(129),
      '{"a":'.repeat(127) + '[1]' + '}'.repeat(127),
      '{"a":'.repeat(128) + '[1]' + '}'.repeat(128),
    ])
      expect(withinJsonDepth(JSON.parse(text))).toBe(
        createJsonDepthGuard()(text) === text.length
      );
  });

  it('accepts values without levels', () => {
    for (const value of [undefined, null, 0, '[[[', true])
      expect(withinJsonDepth(value)).toBe(true);
  });

  it('refuses what would overflow the stack, and a cycle', () => {
    const cycle: { self?: unknown } = {};
    cycle.self = cycle;
    expect(withinJsonDepth(JSON.parse(arrays(1_000_000)))).toBe(false);
    expect(withinJsonDepth(cycle)).toBe(false);
  });
});
