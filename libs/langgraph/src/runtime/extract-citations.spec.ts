import { describe, expect, it } from 'vitest';
import { extractCitations } from './citation-projection.js';

describe('extractCitations', () => {
  it('returns undefined when no citations or sources', () => {
    expect(extractCitations({ additional_kwargs: {} })).toBeUndefined();
    expect(extractCitations({})).toBeUndefined();
  });

  it('reads additional_kwargs.citations', () => {
    const result = extractCitations({
      additional_kwargs: { citations: [{ id: 'a', title: 'Title A', url: 'https://a' }] },
    });
    expect(result).toEqual([{ id: 'a', index: 1, title: 'Title A', url: 'https://a' }]);
  });

  it('falls back to additional_kwargs.sources', () => {
    const result = extractCitations({
      additional_kwargs: { sources: [{ id: 'b', title: 'B', url: 'https://b' }] },
    });
    expect(result).toEqual([{ id: 'b', index: 1, title: 'B', url: 'https://b' }]);
  });

  it('returns undefined for empty array', () => {
    expect(extractCitations({ additional_kwargs: { citations: [] } })).toBeUndefined();
  });
});
