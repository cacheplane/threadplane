// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tracesScenario } from '../traces/scenario';
import { inDatabase, rewardFor, rlScenario as s, scoreTrip, type Clock } from './scenario';

const post = readFileSync(
  join(__dirname, '../../../../../content/blog/2026-12-18-storage-for-reinforcement-learning.mdx'),
  'utf8',
);
const scoreTripPython = /```python\n(from datetime import timedelta[\s\S]*?)\n```/.exec(post)?.[1] ?? '';

/** The post's `score_trip`, with one of the two mistakes the post describes swapped in. */
function pythonFor(clock: Clock): string {
  if (clock === 'filed') return scoreTripPython.replace('e.received_at < cutoff', 'e.occurred_at < cutoff');
  if (clock === 'received') return scoreTripPython.replace('confirmed_at <= e.occurred_at < end', 'confirmed_at <= e.received_at < end');
  return scoreTripPython;
}

type PythonCase = { cutoff: string; events: { kind: string; occurred_at: string; received_at: string }[] };

/** Runs the post's Python on trip 83 for every export and returns the rewards in order. */
function runPython(clock: Clock): (number | null)[] {
  return runPythonCases(
    clock,
    s.exports.map((exp) => ({
      cutoff: exp.cutoffAt,
      events: inDatabase(s.events, exp.buildDay).map((e) => ({
        kind: e.kind,
        occurred_at: e.occurredAt,
        received_at: e.receivedAt,
      })),
    })),
  );
}

/** Runs the post's Python, as written or with one mistake, on each case. */
function runPythonCases(clock: Clock, cases: PythonCase[]): (number | null)[] {
  const program = `${pythonFor(clock)}
import json, sys
from datetime import datetime
from types import SimpleNamespace
when = lambda text: datetime.fromisoformat(text.replace("Z", "+00:00"))
cases = json.loads(sys.argv[1])
confirmed = when(${JSON.stringify(s.events[1].occurredAt)})
out = []
for case in cases:
    events = [SimpleNamespace(kind=e["kind"], occurred_at=when(e["occurred_at"]), received_at=when(e["received_at"])) for e in case["events"]]
    out.append(score_trip(confirmed, events, when(case["cutoff"])))
print(json.dumps(out))
`;
  return JSON.parse(execFileSync('python3', ['-I', '-c', program, JSON.stringify(cases)], { encoding: 'utf8' }));
}

describe('storage post scenario', () => {
  it('finds the post’s score_trip', () => {
    expect(scoreTripPython).toContain('def score_trip(confirmed_at, events, cutoff):');
    expect(pythonFor('filed')).not.toBe(scoreTripPython);
    expect(pythonFor('received')).not.toBe(scoreTripPython);
  });

  it.each(s.clocks.map((clock) => clock.id))('the figure scores trip 83 as the post’s Python does (%s)', (clock) => {
    expect(s.exports.map((exp) => rewardFor(exp, clock))).toEqual(runPython(clock));
  });

  it('gives +1, −1, +1 with both dates, and shows what each mistake does', () => {
    expect(s.exports.map((exp) => rewardFor(exp))).toEqual(s.exports.map((exp) => s.expected[exp.id]));
    expect(s.exports.map((exp) => rewardFor(exp, 'filed'))).toEqual([1, -1, -1]);
    expect(s.exports.map((exp) => rewardFor(exp, 'received'))).toEqual([1, 1, 1]);
  });

  it('a delivery retry changes nothing', () => {
    const retry = { ...s.events[2], id: 'retry', receivedDay: s.retryDay };
    // The table keeps the first receipt; a second row would still score the same.
    expect(scoreTrip(0, [...s.events, retry], 10)).toBe(-1);
    expect(scoreTrip(0, inDatabase([...s.events, retry], 8), 8)).toBe(1);
  });

  it('leaves a complaint whose only receipt is a day-11 webhook retry out of the day-ten dataset', () => {
    // The day-nine delivery never landed; the retry on day 11 is the first receipt.
    const complaint = s.events[2];
    const lateOnly = { ...complaint, receivedDay: s.retryDay, receivedAt: s.events[2].receivedAt.replace('-13T', '-15T') };
    expect(s.retryDay).toBe(11);
    expect(lateOnly.receivedAt).toBe('2026-12-15T12:00:00Z');
    const dayTen = s.exports.find((exp) => exp.cutoffDay === 10 && exp.buildDay === 10);
    expect(dayTen?.cutoffAt).toBe('2026-12-14T12:00:00Z');
    const events = [...s.events.slice(0, 2), lateOnly];
    expect(scoreTrip(0, events, 10)).toBe(1);
    const python = runPythonCases('both', [
      {
        cutoff: dayTen!.cutoffAt,
        events: events.map((e) => ({ kind: e.kind, occurred_at: e.occurredAt, received_at: e.receivedAt })),
      },
    ]);
    expect(python).toEqual([1]);
  });

  it('holds a trip back until its seven days are over', () => {
    expect(scoreTrip(0, s.events, 6)).toBeNull();
    expect(scoreTrip(0, s.events, s.windowDays)).toBe(1);
  });

  it('continues the traces post’s trip', () => {
    expect(s.trip.id).toBe('trip-83');
    expect(s.trip.flight).toBe('F42');
    expect(s.trip.request).toBe(tracesScenario.request);
    const decision = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(post)?.[1] ?? '{}');
    expect(decision.episode_id).toBe(s.trip.id);
    expect(decision.policy_version).toBe(s.trip.policy);
    expect(decision.observation.request).toBe(s.trip.request);
    expect(decision.observation.known_destination).toBeNull();
    expect(decision.action).toBe(`search_${s.trip.booked}`);
  });

  it('agrees with the dates and scores the post states', () => {
    expect(s.events[0].occurredAt.slice(0, 10)).toBe('2026-12-04');
    expect(post).toContain(s.trip.bookedOn);
    expect(post).toContain('| trips-v1 | Dec 12, 12:00 UTC | destination-v3 | +1 |');
    expect(post).toContain('| trips-v2 | Dec 14, 12:00 UTC | destination-v3 | −1 |');
    expect(s.exports[0].cutoffAt).toBe('2026-12-12T12:00:00Z');
    expect(s.exports[1].cutoffAt).toBe('2026-12-14T12:00:00Z');
    expect(post).toContain('reported the wrong destination on day 1. That last one reached us on day 9.');
    expect(post).toContain(`webhook retry on day ${s.retryDay}`);
    expect(post).toContain('`+1`, `−1`, `+1`');
    expect(post).toContain('Wait seven days after confirmation.');
    for (const event of s.events) expect([event.occurred, event.received]).toEqual([`Day ${event.occurredDay}`, `Day ${event.receivedDay}`]);
  });

  it('agrees with the hypothetical routers the post describes', () => {
    const [original, always] = s.routers;
    expect(post).toContain('The original router confirms 90 bookings and 9 of them draw a complaint.');
    expect(post).toContain('The always-ask router confirms 60, with no complaints.');
    for (const router of s.routers) {
      const clean = router.confirmed - router.complaints;
      expect(router.perBooking).toBe(`${Math.round((clean / router.confirmed) * 100)}% of confirmed bookings had no complaint`);
      expect(router.perRequest).toBe(`${clean} of ${router.requests} requests ended in a booking without a complaint`);
    }
    expect(post).toContain('from 90% without a complaint to 100%');
    expect(post).toContain('from 81 bookings without a complaint per 100 requests to 60');
    expect(always.requests - always.confirmed).toBe(40);
    expect(original.confirmed - original.complaints - (always.confirmed - always.complaints)).toBe(21);
  });
});
