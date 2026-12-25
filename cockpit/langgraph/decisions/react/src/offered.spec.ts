import type { AgentDecision, DecisionAnswer, DecisionOutcome } from '@threadplane/core';
import { describe, expect, it } from 'vitest';
import { offeredView } from './offered';
import { CATALOG } from './tools';

function record(
  outcome: DecisionOutcome,
  answers: Record<string, DecisionAnswer> = {},
  name = 'choose-components',
): AgentDecision {
  return { id: `d-${Math.random()}`, name, site: 'run', answers, outcome, at: '2026-12-20T00:00:00Z' };
}
const yes = (probability: number): DecisionAnswer => ({ type: 'yesNo', probability });
const answers = {
  weather_card: yes(0.92),
  flight_status: yes(0.1),
  departures_board: yes(0.3),
  airport_info: yes(0.05),
};
const acted = record({ status: 'acted', selected: ['weather_card'] }, answers);

describe('offeredView', () => {
  it('offers every component with no probability when there is no record', () => {
    expect(offeredView(undefined, CATALOG)).toEqual({
      status: 'none',
      rows: CATALOG.map((name) => ({ name, probability: undefined, offered: true })),
    });
    expect(offeredView([], CATALOG).status).toBe('none');
  });

  it('offers only the selected components when the decision acted', () => {
    expect(offeredView([acted], CATALOG)).toEqual({
      status: 'acted',
      rows: [
        { name: 'weather_card', probability: 0.92, offered: true },
        { name: 'flight_status', probability: 0.1, offered: false },
        { name: 'departures_board', probability: 0.3, offered: false },
        { name: 'airport_info', probability: 0.05, offered: false },
      ],
    });
  });

  it('offers every component when the decision abstained', () => {
    const view = offeredView([record({ status: 'abstained', reason: 'none_fits' }, answers)], CATALOG);
    expect(view.status).toBe('abstained');
    expect(view.rows.every((row) => row.offered)).toBe(true);
    expect(view.rows[0].probability).toBe(0.92);
  });

  it('offers every component and keeps the reason when the decision failed', () => {
    const view = offeredView([record({ status: 'failed', reason: 'timeout' })], CATALOG);
    expect(view).toMatchObject({ status: 'failed', reason: 'timeout' });
    expect(view.rows.every((row) => row.offered && row.probability === undefined)).toBe(true);
  });

  it('ignores a newer record with another name', () => {
    const other = record({ status: 'failed', reason: 'error' }, {}, 'route-question');
    expect(offeredView([acted, other], CATALOG).status).toBe('acted');
  });

  it('ignores an answer for a name that is not in the catalog', () => {
    const view = offeredView(
      [record({ status: 'acted', selected: ['weather_card'] }, { ...answers, seat_map: yes(0.99) })],
      CATALOG,
    );
    expect(view.rows.map((row) => row.name)).toEqual([...CATALOG]);
  });

  it('offers a catalog component the decision model gave no answer for', () => {
    const { airport_info: _missing, ...partial } = answers;
    const view = offeredView([record({ status: 'acted', selected: ['weather_card'] }, partial)], CATALOG);
    expect(view.rows[3]).toEqual({ name: 'airport_info', probability: undefined, offered: true });
    expect(view.rows[1].offered).toBe(false);
  });

  it('reads a malformed answer as no probability without throwing', () => {
    const malformed = { ...answers, weather_card: { type: 'yesNo' } as unknown as DecisionAnswer };
    const view = offeredView([record({ status: 'acted', selected: ['weather_card'] }, malformed)], CATALOG);
    expect(view.rows[0]).toEqual({ name: 'weather_card', probability: undefined, offered: true });
  });

  it('uses the last matching record among many', () => {
    const many = Array.from({ length: 49 }, () => record({ status: 'failed', reason: 'error' }));
    expect(offeredView([...many, acted], CATALOG).status).toBe('acted');
    expect(offeredView([acted, ...many], CATALOG)).toMatchObject({ status: 'failed', reason: 'error' });
  });
});
