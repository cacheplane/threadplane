/**
 * Every value the 0.4.0 release post's figures show. `scenario.spec.ts`
 * checks them against the examples they come from (the json-render dashboard
 * and the Strands approval example) and against the post's text.
 */
const trend = [
  { month: '2025-05', onTimePct: 82.4 },
  { month: '2025-06', onTimePct: 81.1 },
  { month: '2025-07', onTimePct: 79.8 },
  { month: '2025-08', onTimePct: 80.5 },
  { month: '2025-09', onTimePct: 83.2 },
  { month: '2025-10', onTimePct: 84.0 },
  { month: '2025-11', onTimePct: 82.6 },
  { month: '2025-12', onTimePct: 78.9 },
  { month: '2026-01', onTimePct: 80.2 },
  { month: '2026-02', onTimePct: 81.7 },
  { month: '2026-03', onTimePct: 82.8 },
  { month: '2026-04', onTimePct: 84.2 },
] as const;

export type Receipt = 'Booked' | 'Declined' | 'Slot unavailable';

export const releaseScenario = {
  dashboard: {
    label: 'On-time arrivals',
    chartName: 'On-time arrivals by month, May 2025 to April 2026. April: 84.2%.',
    latest: { month: '2026-04', value: '84.2%', delta: '+1.4%' },
    trend,
    rateElement: {
      type: 'stat_card',
      props: {
        label: 'On-time arrivals',
        value: { $state: '/on_time/value' },
        delta: { $state: '/on_time/delta' },
      },
    },
    trendElement: {
      type: 'line_chart',
      props: {
        title: 'On-time arrivals',
        data: { $state: '/on_time_trend' },
        xKey: 'month',
        yKey: 'on_time_pct',
      },
    },
  },
  approval: {
    meeting: 'Design review',
    slot: 'Tuesday 10:00',
    length: '30 min',
    receipts: { booked: 'Booked', declined: 'Declined', unavailable: 'Slot unavailable' } satisfies Record<
      'booked' | 'declined' | 'unavailable',
      Receipt
    >,
    clients: [
      {
        framework: 'React',
        thread: 1,
        label: 'React · thread 1',
        lines: {
          booked: 'reserve "Tuesday 10:00" · thread 1 → booked',
          unavailable: 'reserve "Tuesday 10:00" · thread 1 → slot taken → unavailable',
          declined: 'decline · thread 1 → nothing reserved',
        },
      },
      {
        framework: 'Angular',
        thread: 2,
        label: 'Angular · thread 2',
        lines: {
          booked: 'reserve "Tuesday 10:00" · thread 2 → booked',
          unavailable: 'reserve "Tuesday 10:00" · thread 2 → slot taken → unavailable',
          declined: 'decline · thread 2 → nothing reserved',
        },
      },
    ],
  },
} as const;
