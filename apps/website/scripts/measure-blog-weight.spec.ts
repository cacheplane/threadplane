import { describe, expect, it } from 'vitest';
import { summarizeScripts } from './measure-blog-weight.mjs';

describe('summarizeScripts', () => {
  it('sums encoded sizes into kilobytes', () => {
    const summary = summarizeScripts([
      { url: 'http://x/_next/static/chunks/a.js', encodedBodySize: 1024 },
      { url: 'http://x/_next/static/chunks/b.js', encodedBodySize: 2560 },
    ]);
    expect(summary.totalKb).toBe(3.5);
  });

  it('lists chunk paths sorted without origin or query', () => {
    const summary = summarizeScripts([
      { url: 'http://x/_next/static/chunks/b.js?v=1', encodedBodySize: 1 },
      { url: 'http://x/_next/static/chunks/a.js', encodedBodySize: 1 },
    ]);
    expect(summary.chunks).toEqual(['/_next/static/chunks/a.js', '/_next/static/chunks/b.js']);
  });
});
