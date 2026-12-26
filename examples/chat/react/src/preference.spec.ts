import { describe, expect, it } from 'vitest';
import { GEN_UI_OPTIONS, readGenUiMode, writeGenUiMode } from './preference';

function store(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

describe('the generative UI preference', () => {
  it('offers exactly the three values the graph matches on', () => {
    expect(GEN_UI_OPTIONS.map((option) => option.value)).toEqual([
      'a2ui',
      'json-render',
      'answer-ui',
    ]);
  });

  it('defaults to A2UI, the graph default', () => {
    expect(readGenUiMode(store())).toBe('a2ui');
    expect(readGenUiMode(null)).toBe('a2ui');
  });

  it('restores a saved choice and ignores a stale one', () => {
    const saved = store();
    writeGenUiMode(saved, 'answer-ui');
    expect(readGenUiMode(saved)).toBe('answer-ui');
    expect(
      readGenUiMode(store({ 'threadplane-chat-react:gen-ui-mode': 'legacy' }))
    ).toBe('a2ui');
  });

  it('reads the former name of Answer UI as the current one', () => {
    expect(
      readGenUiMode(
        store({ 'threadplane-chat-react:gen-ui-mode': 'intelligent-ui' })
      )
    ).toBe('answer-ui');
  });

  it('survives a store that throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(readGenUiMode(broken)).toBe('a2ui');
    expect(() => writeGenUiMode(broken, 'json-render')).not.toThrow();
  });
});
