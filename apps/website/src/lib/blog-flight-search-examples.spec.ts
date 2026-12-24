// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { tracesScenario as scenario } from '../components/blog/figures/traces/scenario';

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

describe('traces figures scenario', () => {
  const sum = (spans: readonly { ms: number }[]) => spans.reduce((total, span) => total + span.ms, 0);
  const firstTypescript = article.split('```typescript\n')[1].split('\n```')[0].split('\n');

  it("uses the post's tool call", () => {
    const original = JSON.parse(article.split('```json\n')[1].split('```')[0]);
    const call = original.tool_calls[0];
    expect(scenario.toolCall).toEqual({ id: call.id, name: call.name, args: call.args });
  });

  it('adds up to the timings the post gives', () => {
    expect(sum(scenario.run)).toBe(8000);
    expect(scenario.run.map((span) => span.ms)).toEqual([600, 6500, 900]);
    expect(sum(scenario.attempts)).toBe(scenario.run[1].ms);
    expect(scenario.attempts.map((span) => span.ms)).toEqual([5000, 500, 1000]);
    for (const phrase of ['600 milliseconds', '6.5 seconds', '900 milliseconds', 'eight seconds', 'Five seconds into the first request', 'Half a second', 'in a second']) {
      expect(article).toContain(phrase);
    }
  });

  it("pins the access log lines where the post's retry puts them", () => {
    for (const entry of scenario.accessLog) expect(article).toContain(entry.text);
    expect(scenario.accessLog.map((entry) => entry.atMs)).toEqual([0, scenario.attempts[0].ms + scenario.attempts[1].ms]);
  });

  it("matches the post's saved-thread table", () => {
    const [m1, m2, m3, m4] = scenario.messages;
    expect(article).toContain(`| m1 | Me | ${m1.text} |`);
    expect(article).toContain(`| m4 | Model | ${m4.text} |`);
    expect(scenario.messages.map((m) => m.hiddenInChat)).toEqual([false, true, true, false]);
    expect(m2.text).toContain('c7');
    expect(m3.text).toContain('c7');
    expect(m3.text).toContain('F42');
    expect(article).toContain(`> **Me** — ${scenario.request}`);
    expect(article).toContain(`> **Assistant** — ${scenario.reply}`);
  });

  it.each(scenario.serverCases.map((c) => [c.label, c] as const))(
    'gets the result runSearch gives for %s',
    async (_, serverCase) => {
      const search = vi.fn().mockResolvedValue([oregon, maine]);
      const result = await runSearch(serverCase.raw, { ...trip, destination: serverCase.destination }, search);
      expect(result.kind).toBe(serverCase.expect.kind);
      expect(search).toHaveBeenCalledTimes(serverCase.expect.searches);
      if ('query' in serverCase.expect) expect(search).toHaveBeenCalledWith(serverCase.expect.query);
    },
  );

  it('highlights lines that exist in the server code', () => {
    for (const serverCase of scenario.serverCases) {
      for (const line of serverCase.lines) expect(firstTypescript[line - 1]?.trim(), `${serverCase.id} line ${line}`).toBeTruthy();
    }
    expect(firstTypescript[12]).toContain("'invalid-input'");
    expect(firstTypescript[15]).toContain("'choose-airport'");
    expect(firstTypescript[18]).toContain('search({ to, after })');
  });

  it('accepts the laptop offer before the phone changes the trip and refuses it after', async () => {
    const { trip: t, beforeChange, afterChange } = scenario.twoDevices;
    const laptop = { id: t.id, version: t.before, destination: 'PDX' };
    const offers = await runSearch({ after: '18:00' }, laptop, vi.fn().mockResolvedValue([oregon]));
    expect(flightForApproval(beforeChange.accepted, laptop, offers)?.id).toBe(beforeChange.accepted);
    const changed = { id: t.id, version: t.after, destination: 'PWM' };
    expect(flightForApproval(beforeChange.accepted, changed, offers)).toBe(afterChange.accepted);
    expect(afterChange.reoffer).toBe(scenario.flights.maine.id);
  });

  it('uses the flights the post and its tests name', () => {
    expect(scenario.flights.oregon).toEqual(oregon);
    expect(scenario.flights.maine).toEqual(maine);
    expect(article).toContain('Flight F42 departs at 19:10');
  });

  it("totals the trials the way the post's prose does", () => {
    const { original, revised } = scenario.trials;
    for (const prompt of [original, revised]) {
      const failed = prompt.ambiguous.searchedTooEarly + prompt.clear.askedUnnecessarily;
      expect(prompt.ambiguous.total + prompt.clear.total - failed).toBe(18);
    }
    expect(article).toContain('Suppose both versions pass 18 of 20 trials.');
  });
});

