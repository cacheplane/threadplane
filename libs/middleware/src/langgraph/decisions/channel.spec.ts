import { describe, expect, it } from 'vitest';
import { decisionsChannel, reduceDecisions } from './channel.js';
import type { DecisionRecord } from './types.js';

const rec = (id: string): DecisionRecord => ({
  id,
  name: 'route',
  site: 'run',
  answers: {},
  outcome: { status: 'acted' },
  at: '2026-12-20T00:00:00.000Z',
});

describe('reduceDecisions', () => {
  it('appends, replaces by id in place, and keeps the newest 50', () => {
    const many = Array.from({ length: 60 }, (_, i) => rec(`d${i}`));
    expect(reduceDecisions([], many).map((r) => r.id)).toEqual(many.slice(10).map((r) => r.id));
    expect(
      reduceDecisions([rec('a'), rec('b')], [{ ...rec('a'), name: 'n2' }]).map((r) => r.name)
    ).toEqual(['n2', 'route']);
    expect(reduceDecisions([rec('a')], undefined)).toEqual([rec('a')]);
    expect(reduceDecisions(undefined, rec('a'))).toEqual([rec('a')]);
  });

  it('keeps the position of a replaced record', () => {
    const out = reduceDecisions([rec('a'), rec('b'), rec('c')], { ...rec('b'), name: 'x' });
    expect(out.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(out[1].name).toBe('x');
  });

  it('resolves duplicate ids inside one update to the last one', () => {
    const out = reduceDecisions([], [rec('a'), { ...rec('a'), name: 'last' }]);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe('last');
  });

  it('treats a null update as no change and keeps working afterwards', () => {
    const afterNull = reduceDecisions([rec('a')], null as never);
    expect(afterNull).toEqual([rec('a')]);
    expect(reduceDecisions(afterNull, rec('b')).map((r) => r.id)).toEqual(['a', 'b']);
    expect(reduceDecisions([], null as never)).toEqual([]);
  });

  it('skips entries that are not objects with a string id, in the update and in the list', () => {
    const junk = [null, undefined, 'x', 3, [], { id: 7 }, { name: 'no id' }] as never[];
    expect(reduceDecisions([], [rec('a'), ...junk, rec('b')]).map((r) => r.id)).toEqual([
      'a',
      'b',
    ]);
    expect(reduceDecisions([rec('a'), ...junk], rec('b')).map((r) => r.id)).toEqual(['a', 'b']);
    expect(reduceDecisions([null] as never, rec('a')).map((r) => r.id)).toEqual(['a']);
    expect(reduceDecisions([], 'not a record' as never)).toEqual([]);
  });

  it('honours a custom keep and does not mutate its input', () => {
    const current = [rec('a'), rec('b')];
    expect(reduceDecisions(current, rec('c'), 2).map((r) => r.id)).toEqual(['b', 'c']);
    expect(current.map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('decisionsChannel', () => {
  it('declares a decisions channel with an empty default and the reducer', () => {
    const { decisions } = decisionsChannel({ keep: 2 });
    const spec = decisions as unknown as {
      operator: (a: DecisionRecord[], b: DecisionRecord[]) => DecisionRecord[];
      initialValueFactory: () => DecisionRecord[];
    };
    expect(spec.initialValueFactory()).toEqual([]);
    expect(spec.operator([rec('a'), rec('b')], [rec('c')]).map((r) => r.id)).toEqual(['b', 'c']);
  });
});
