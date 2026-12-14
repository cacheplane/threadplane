// @vitest-environment node
import { expect, it } from 'vitest';
import { GET, dynamic } from './route';
import { readApiIndex } from '../../../lib/api-reference';

it('serves every export with only what the sidebar reads, as a static file', async () => {
  expect(dynamic).toBe('force-static');
  const { symbols } = await GET().json();
  const index = readApiIndex();
  expect(symbols.map((symbol: { href: string }) => symbol.href)).toEqual(
    index.symbols.map((symbol) => symbol.href)
  );
  for (const symbol of symbols)
    expect(Object.keys(symbol).sort()).toEqual([
      'entrypointId',
      'href',
      'isDeprecated',
      'name',
    ]);
});
