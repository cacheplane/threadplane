/**
 * Friday's flight search, as the traces post tells it.
 *
 * Every figure in "What Is the Difference Between Traces and Raw Message
 * History?" draws from this module, and blog-flight-search-examples.spec.ts
 * checks it against the post: its tool call, timings, access log, saved
 * messages, and the results of the post's own runSearch and
 * flightForApproval. The one value the post does not state, Maine's 7:30 pm
 * flight F75, comes from that spec's fixtures.
 *
 * This is an illustrative scenario, not a recording.
 */

export type ServerResultKind = 'invalid-input' | 'choose-airport' | 'results';

export const tracesScenario = {
  request: 'Find a flight to Portland after 6 pm.',
  reply: "There's a 7:10 pm flight. Would you like it?",
  messages: [
    { id: 'm1', from: 'Me', text: 'Find a flight to Portland after 6 pm.', hiddenInChat: false },
    {
      id: 'm2',
      from: 'Model',
      text: 'Call search_flights with to: "PDX" and after: "18:00". Call ID c7.',
      hiddenInChat: true,
    },
    { id: 'm3', from: 'Tool', text: 'Result for c7. Flight F42 departs at 19:10.', hiddenInChat: true },
    { id: 'm4', from: 'Model', text: "There's a 7:10 pm flight. Would you like it?", hiddenInChat: false },
  ],
  toolCall: { id: 'c7', name: 'search_flights', args: { to: 'PDX', after: '18:00' } },
  run: [
    { label: 'Model requests the search', ms: 600, tone: 'model' },
    { label: 'search_flights · c7', ms: 6500, tone: 'code' },
    { label: 'Model writes the reply', ms: 900, tone: 'model' },
  ],
  attempts: [
    { label: 'Search for PDX', ms: 5000, tone: 'fail', outcome: 'Timed out' },
    { label: 'Retry delay', ms: 500, tone: 'wait', outcome: 'Waiting' },
    { label: 'Retry for PDX', ms: 1000, tone: 'ok', outcome: 'HTTP 200 · F42' },
  ],
  accessLog: [
    { atMs: 0, text: '15:04:00.600  GET /flights?to=PDX&after=18:00' },
    { atMs: 5500, text: '15:04:06.100  GET /flights?to=PDX&after=18:00' },
  ],
  flights: {
    oregon: { id: 'F42', to: 'PDX', departs: '19:10' },
    maine: { id: 'F75', to: 'PWM', departs: '19:30' },
  },
  trials: {
    original: {
      ambiguous: { total: 10, searchedTooEarly: 2 },
      clear: { total: 10, askedUnnecessarily: 0 },
    },
    revised: {
      ambiguous: { total: 10, searchedTooEarly: 0 },
      clear: { total: 10, askedUnnecessarily: 2 },
    },
  },
  serverCases: [
    {
      id: 'friday',
      label: 'Friday’s call',
      raw: { to: 'PDX', after: '18:00' },
      destination: 'PWM',
      expect: { kind: 'invalid-input', searches: 0 },
      lines: [9, 12, 13],
    },
    {
      id: 'blank',
      label: 'Blank destination',
      raw: { after: '18:00' },
      destination: null,
      expect: { kind: 'choose-airport', searches: 0 },
      lines: [15, 16],
    },
    {
      id: 'maine',
      label: 'Maine picked',
      raw: { after: '18:00' },
      destination: 'PWM',
      expect: { kind: 'results', searches: 1, query: { to: 'PWM', after: '18:00' } },
      lines: [15, 19],
    },
  ],
  twoDevices: {
    trip: { id: 'trip-83', before: 2, after: 3 },
    beforeChange: { accepted: 'F42' },
    afterChange: { accepted: null, reoffer: 'F75' },
  },
} as const;

export type TracesScenario = typeof tracesScenario;
export type ServerCase = TracesScenario['serverCases'][number];
