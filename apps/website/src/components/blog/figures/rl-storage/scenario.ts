/**
 * Trip 83, the late complaint and the two exports, as the reinforcement
 * learning storage post tells them. The trip, the flight and the request are
 * the traces post's (see ../traces/scenario.ts); this post picks the story up
 * after the booking.
 *
 * `scenario.spec.ts` runs the post's own Python `score_trip` on these events
 * and checks that `scoreTrip` below agrees with it, then checks every date,
 * score and count against the post's text.
 *
 * This is an illustrative scenario, not a recording.
 */
import { tracesScenario } from '../traces/scenario';

export type Clock = 'both' | 'filed' | 'received';

export interface OutcomeEvent {
  id: string;
  label: string;
  kind: 'approved' | 'confirmed' | 'wrong_destination';
  /** Days after the booking, and the same instant as an ISO string. */
  occurredDay: number;
  occurredAt: string;
  receivedDay: number;
  receivedAt: string;
  /** The days as the figure's table writes them. */
  occurred: string;
  received: string;
}

export interface Export {
  id: string;
  label: string;
  /** The day the export runs: the database holds what arrived by then. */
  buildDay: number;
  /** Its feedback cutoff. */
  cutoffDay: number;
  cutoffAt: string;
  /** What the export is: a first build or a rebuild later on. */
  note: string;
}

const day = (n: number) => `2026-12-${String(4 + n).padStart(2, '0')}T12:00:00Z`;

export const rlScenario = {
  trip: {
    id: tracesScenario.twoDevices.trip.id,
    request: tracesScenario.request,
    flight: tracesScenario.flights.oregon.id,
    wanted: 'PWM',
    booked: tracesScenario.flights.oregon.to,
    bookedOn: 'Friday, December 4, 2026',
    policy: 'router-12',
  },
  windowDays: 7,
  rule: 'destination-v3',
  events: [
    {
      id: 'approve',
      label: 'I clicked Approve',
      kind: 'approved',
      occurredDay: 0,
      occurredAt: day(0),
      receivedDay: 0,
      receivedAt: day(0),
      occurred: 'Day 0',
      received: 'Day 0',
    },
    {
      id: 'confirm',
      label: 'The airline confirmed F42',
      kind: 'confirmed',
      occurredDay: 0,
      occurredAt: day(0),
      receivedDay: 0,
      receivedAt: day(0),
      occurred: 'Day 0',
      received: 'Day 0',
    },
    {
      id: 'complaint',
      label: 'I reported the wrong destination',
      kind: 'wrong_destination',
      occurredDay: 1,
      occurredAt: day(1),
      receivedDay: 9,
      receivedAt: day(9),
      occurred: 'Day 1',
      received: 'Day 9',
    },
  ] satisfies OutcomeEvent[],
  /** The webhook retry on day 11 carries the complaint's source event ID. */
  retryDay: 11,
  exports: [
    {
      id: 'trips-v1',
      label: 'trips-v1 on day 8',
      buildDay: 8,
      cutoffDay: 8,
      cutoffAt: day(8),
      note: 'Built on day 8',
    },
    {
      id: 'trips-v2',
      label: 'trips-v2 on day 10',
      buildDay: 10,
      cutoffDay: 10,
      cutoffAt: day(10),
      note: 'Built on day 10',
    },
    {
      id: 'trips-v1-rebuilt',
      label: 'trips-v1, rebuilt on day 10',
      buildDay: 10,
      cutoffDay: 8,
      cutoffAt: day(8),
      note: 'Day 8 cutoff, run against day 10’s database',
    },
  ] satisfies Export[],
  /** The reward each export gets for trip 83 when both clocks are used. */
  expected: { 'trips-v1': 1, 'trips-v2': -1, 'trips-v1-rebuilt': 1 },
  clocks: [
    { id: 'both', label: 'Filing date and receipt date' },
    { id: 'filed', label: 'Filing date only' },
    { id: 'received', label: 'Receipt date only' },
  ] satisfies { id: Clock; label: string }[],
  /** Hypothetical: 100 trip requests per router, same follow-up period. */
  routers: [
    {
      id: 'original',
      label: 'Original',
      requests: 100,
      confirmed: 90,
      complaints: 9,
      perBooking: '90% of confirmed bookings had no complaint',
      perRequest: '81 of 100 requests ended in a booking without a complaint',
    },
    {
      id: 'always-ask',
      label: 'Always ask',
      requests: 100,
      confirmed: 60,
      complaints: 0,
      perBooking: '100% of confirmed bookings had no complaint',
      perRequest: '60 of 100 requests ended in a booking without a complaint',
    },
  ],
  denominators: [
    { id: 'booking', label: 'Out of confirmed bookings' },
    { id: 'request', label: 'Out of every request' },
  ],
} as const;

export type RlScenario = typeof rlScenario;
export type ExportId = RlScenario['exports'][number]['id'];

/**
 * The post's `score_trip`, in TypeScript, for the figure. `clock` swaps in the
 * two mistakes the post describes: judging both checks by the filing date, or
 * both by the receipt date. Days stand in for the UTC timestamps.
 */
export function scoreTrip(
  confirmedDay: number,
  events: readonly OutcomeEvent[],
  cutoffDay: number,
  clock: Clock = 'both',
): 1 | -1 | null {
  const end = confirmedDay + rlScenario.windowDays;
  if (cutoffDay < end) return null;
  const qualifies = (e: OutcomeEvent) => {
    const when = clock === 'received' ? e.receivedDay : e.occurredDay;
    return confirmedDay <= when && when < end;
  };
  const known = (e: OutcomeEvent) => (clock === 'filed' ? e.occurredDay : e.receivedDay) < cutoffDay;
  const wrong = events.some((e) => e.kind === 'wrong_destination' && qualifies(e) && known(e));
  return wrong ? -1 : 1;
}

/** The events in the database on the day an export runs. */
export function inDatabase(events: readonly OutcomeEvent[], buildDay: number) {
  return events.filter((e) => e.receivedDay <= buildDay);
}

/** Trip 83's reward in one export, judged by one clock rule. */
export function rewardFor(exp: Export, clock: Clock = 'both') {
  return scoreTrip(0, inDatabase(rlScenario.events, exp.buildDay), exp.cutoffDay, clock);
}
