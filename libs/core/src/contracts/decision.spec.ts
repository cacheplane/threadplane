import { describe, expect, it } from 'vitest';
import { agentDecisionsFromState } from './decision.js';

const record = {
  id: 'd1',
  name: 'route',
  site: 'run',
  at: '2026-12-20T00:00:00.000Z',
  answers: {
    intent: {
      type: 'choice',
      choice: 'chat',
      probabilities: { chat: 0.9, filter: 0.1 },
    },
  },
  outcome: { status: 'acted', selected: ['chat'] },
};

describe('agentDecisionsFromState', () => {
  it('reads valid records from the decisions key, oldest first', () => {
    expect(agentDecisionsFromState({ decisions: [record] })).toEqual([record]);
  });
  it('returns undefined when the key holds no list', () => {
    for (const state of [undefined, null, 3, {}, { decisions: 'x' }, { decisions: {} }])
      expect(agentDecisionsFromState(state)).toBeUndefined();
  });
  it('returns an empty list for an empty list', () => {
    expect(agentDecisionsFromState({ decisions: [] })).toEqual([]);
  });
  it('skips entries that are not records', () => {
    const bad = [
      null,
      'x',
      { ...record, id: 3 },
      { ...record, name: undefined },
      { ...record, answers: 'x' },
      { ...record, outcome: { status: 'done' } },
      { ...record, outcome: null },
    ];
    expect(agentDecisionsFromState({ decisions: [...bad, record] })).toEqual([
      record,
    ]);
  });
  it('keeps a record with an unknown answer type and extra keys', () => {
    const future = {
      ...record,
      id: 'd2',
      extra: 1,
      answers: { box: { type: 'box', x: 1 } },
    };
    expect(agentDecisionsFromState({ decisions: [future] })).toEqual([future]);
  });
});
