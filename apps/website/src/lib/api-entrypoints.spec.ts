// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readApiIndex } from './api-reference';
import { allApiEntrypoints, resolveApiEntrypoints } from './api-entrypoints';

describe('API import paths in the docs bundle', () => {
  it('are the import paths of the generated index a page used to send', () => {
    expect(allApiEntrypoints).toEqual(readApiIndex().entrypoints);
  });

  it('resolves ids in the order given and defaults to all of them', () => {
    expect(resolveApiEntrypoints()).toBe(allApiEntrypoints);
    const [first, second] = allApiEntrypoints;
    expect(resolveApiEntrypoints([second.id, first.id])).toEqual([
      second,
      first,
    ]);
    const own = { ...first, id: 'own' };
    expect(resolveApiEntrypoints([own])).toEqual([own]);
    expect(() => resolveApiEntrypoints(['missing'])).toThrow(/missing/);
  });
});
