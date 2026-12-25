import type { AgentDecision, DecisionAnswer, DecisionOutcome } from '@threadplane/core';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OfferedPanel } from './offered-panel';
import { CATALOG } from './tools';

afterEach(cleanup);
const yes = (probability: number): DecisionAnswer => ({ type: 'yesNo', probability });
const decision = (outcome: DecisionOutcome, answers: Record<string, DecisionAnswer> = {}): AgentDecision => ({
  id: 'd1', name: 'choose-components', site: 'run', answers, outcome, at: '2026-12-20T00:00:00Z',
});
/** Each row as "name probability label". */
function rows(view: ReturnType<typeof render>) {
  return [...view.container.querySelectorAll('li')].map((row) =>
    [...row.children].map((cell) => cell.textContent).join(' '));
}

describe('OfferedPanel', () => {
  it('asks for a message when there is no record', () => {
    const view = render(<OfferedPanel decisions={undefined} catalog={CATALOG} />);
    expect(view.getByRole('heading', { name: 'Offered components' })).toBeTruthy();
    expect(view.getByText('Send a message to see which components the decision model offers.')).toBeTruthy();
    expect(view.container.querySelector('li')).toBeNull();
  });

  it('shows each probability and whether the component was offered when the decision acted', () => {
    const view = render(<OfferedPanel catalog={CATALOG} decisions={[decision(
      { status: 'acted', selected: ['weather_card'] },
      { weather_card: yes(0.917), flight_status: yes(0.1), departures_board: yes(0.3) },
    )]} />);
    expect(rows(view)).toEqual([
      'weather_card 92% Offered',
      'flight_status 10% Held back',
      'departures_board 30% Held back',
      'airport_info — Offered',
    ]);
    expect(view.container.querySelector('li[data-offered="false"]')?.textContent).toContain('flight_status');
    expect([...view.container.querySelectorAll('li > code')].map((name) => name.getAttribute('title'))).toEqual([...CATALOG]);
    expect(view.container.querySelectorAll('p')).toHaveLength(0);
  });

  it('says every component was offered when the decision abstained', () => {
    const view = render(<OfferedPanel catalog={CATALOG} decisions={[decision(
      { status: 'abstained', reason: 'none_fits' }, { weather_card: yes(0.2) },
    )]} />);
    expect(view.getByText('No component was a confident match, so every component was offered.')).toBeTruthy();
    expect(rows(view)[0]).toBe('weather_card 20% Offered');
    expect(rows(view).every((row) => row.endsWith(' Offered'))).toBe(true);
  });

  it('gives the reason and offers every component when the decision failed', () => {
    const view = render(<OfferedPanel catalog={CATALOG} decisions={[decision({ status: 'failed', reason: 'timeout' })]} />);
    expect(view.getByText('The decision failed (timeout), so every component was offered.')).toBeTruthy();
    expect(rows(view)).toEqual(CATALOG.map((name) => `${name} — Offered`));
  });
});
