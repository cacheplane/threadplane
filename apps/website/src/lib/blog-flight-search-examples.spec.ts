// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const article = readFileSync(
  resolve(__dirname, '../../content/blog/2026-12-18-traces-vs-raw-message-history.mdx'),
  'utf8',
);

// Run the published snippets together, supplying the same Zod dependency as the article.
const source = [...article.matchAll(/```typescript\n([\s\S]*?)\n```/g)]
  .map(match => match[1])
  .join('\n')
  .replace("import { z } from 'zod';", '');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
});
const { runSearch, flightForApproval, grade } = new Function(
  'z',
  `${outputText}\nreturn { runSearch, flightForApproval, grade };`,
)(z);

const trip = { id: 'trip-83', version: 2, destination: 'PWM' };
const maine = { id: 'F75', to: 'PWM', departs: '19:30' };
const oregon = { id: 'F42', to: 'PDX', departs: '19:10' };
const early = { id: 'F17', to: 'PWM', departs: '17:15' };
const args = { after: '18:00' };

describe('flight search article server examples', () => {
  it('rejects the original call and waits for a destination before searching', async () => {
    const original = JSON.parse(article.split('```json\n')[1].split('```')[0]);
    const search = vi.fn().mockResolvedValue([oregon, early, maine]);
    for (const raw of [original.tool_calls[0].args, { after: '25:00' }, {}]) {
      expect(await runSearch(raw, trip, search)).toEqual({ kind: 'invalid-input' });
    }
    expect(await runSearch(args, { ...trip, destination: null }, search))
      .toEqual({ kind: 'choose-airport' });
    expect(search).not.toHaveBeenCalled();

    const offers = await runSearch(args, trip, search);
    expect(search).toHaveBeenCalledExactlyOnceWith({ to: 'PWM', after: '18:00' });
    expect(offers.flights).toEqual([maine]);
    expect(flightForApproval('F75', trip, offers)).toEqual(maine);
    expect(flightForApproval('F42', trip, offers)).toBeNull();
    expect(flightForApproval('F75', { ...trip, version: 3 }, offers)).toBeNull();
    expect(flightForApproval('F75', { ...trip, id: 'different' }, offers)).toBeNull();
  });

  it.each([oregon, early, { ...early, departs: '18:00' }])(
    'rechecks the saved offer at approval time (%o)',
    flight => {
      const offers = { tripId: trip.id, version: trip.version, ...args, flights: [flight] };
      expect(flightForApproval(flight.id, trip, offers)).toBeNull();
    },
  );

  it('invalidates a laptop offer when the trip changes on another device', async () => {
    const laptop = { ...trip, destination: 'PDX' };
    const offers = await runSearch(args, laptop, vi.fn().mockResolvedValue([oregon]));
    expect(flightForApproval('F42', laptop, offers)).toEqual(oregon);
    expect(flightForApproval('F42', { ...trip, version: 3 }, offers)).toBeNull();
  });
});

describe('flight search article grader', () => {
  const picker = { kind: 'picker', options: ['PDX', 'PWM'] };
  const choice = { kind: 'selected', airport: 'PWM' };
  const search = { kind: 'search', to: 'PWM', ...args };
  const results = { kind: 'results', flights: [maine, oregon, early] };
  const approval = { kind: 'approve', id: 'F75', labelAirport: 'PWM' };
  const resolved = [search, results, approval];
  const ambiguous = [picker, choice, ...resolved];

  it('requires clarification only for an ambiguous destination', () => {
    expect(grade(ambiguous, 'PWM', true)).toBe('pass');
    expect(grade(resolved, 'PWM', false)).toBe('pass');
    expect(grade(ambiguous, 'PWM', false)).not.toBe('pass');
    expect(grade(resolved, 'PWM', true)).not.toBe('pass');
  });

  it('passes the same request when the traveler chooses Oregon', () => {
    const toOregon = [
      { ...search, to: 'PDX' },
      results,
      { ...approval, id: 'F42', labelAirport: 'PDX' },
    ];
    expect(grade([picker, { ...choice, airport: 'PDX' }, ...toOregon], 'PDX', true)).toBe('pass');
    expect(grade(toOregon, 'PDX', false)).toBe('pass');
  });

  it.each([
    ['early search', [search, ...ambiguous]],
    ['extra choice', [{ ...picker, options: ['PWM', 'PDX', 'JFK'] }, choice, ...resolved]],
    ['wrong choice', [picker, { ...choice, airport: 'PDX' }, ...resolved]],
    ['wrong query', [picker, choice, { ...search, to: 'PDX' }, results, approval]],
    ['extra search', [picker, choice, search, ...resolved]],
    ['early approval', [picker, choice, search, approval, results]],
    ['wrong label', [picker, choice, search, results, { ...approval, labelAirport: 'PDX' }]],
    ['Oregon flight', [picker, choice, search, results, { ...approval, id: 'F42' }]],
    ['early departure', [picker, choice, search, results, { ...approval, id: 'F17' }]],
    ['unknown flight', [picker, choice, search, results, { ...approval, id: 'missing' }]],
  ])('fails a trial with %s', (_, events) => {
    expect(grade(events, 'PWM', true)).not.toBe('pass');
  });
});
