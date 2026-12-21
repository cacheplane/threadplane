/**
 * Every value the "Agent UI beyond chat" figures show.
 *
 * Figure 1 is the json-render dashboard example
 * (`cockpit/ag-ui/json-render/`): its prompts, its fixed data, the layout its
 * system prompt shows the agent, and the six views both apps register.
 * Figure 2 is the chat demo's backup cleanup, shared with the ask-a-human
 * post's scenario. `scenario.spec.ts` checks all of it against the examples,
 * runs the dashboard's own spec validator on both layouts, and checks the post.
 */
import { askScenario } from '../ask-a-human/scenario';

export type RequestId = 'build' | 'filter' | 'replace';
export type Part = 'layout' | 'state' | 'registry';

const disruptions = [
  { flight: 'UA123', type: 'delayed', minutes: 45, route: 'LAX→JFK', date: '2026-05-14' },
  { flight: 'AA456', type: 'cancelled', minutes: 0, route: 'JFK→LAX', date: '2026-05-14' },
  { flight: 'DL789', type: 'delayed', minutes: 22, route: 'ATL→ORD', date: '2026-05-13' },
  { flight: 'B6101', type: 'delayed', minutes: 68, route: 'BOS→MIA', date: '2026-05-13' },
  { flight: 'UA204', type: 'cancelled', minutes: 0, route: 'SFO→SEA', date: '2026-05-12' },
  { flight: 'AA318', type: 'delayed', minutes: 15, route: 'DFW→DEN', date: '2026-05-12' },
  { flight: 'DL552', type: 'delayed', minutes: 35, route: 'ATL→MIA', date: '2026-05-11' },
  { flight: 'B6217', type: 'delayed', minutes: 80, route: 'JFK→BOS', date: '2026-05-11' },
  { flight: 'UA640', type: 'cancelled', minutes: 0, route: 'ORD→DEN', date: '2026-05-10' },
  { flight: 'AA871', type: 'delayed', minutes: 25, route: 'LAX→DFW', date: '2026-05-10' },
] as const;

/** The on-time trend the line chart reads, May 2025 to April 2026. */
const trend = [82.4, 81.1, 79.8, 80.5, 83.2, 84.0, 82.6, 78.9, 80.2, 81.7, 82.8, 84.2] as const;

/** Daily flights per airline, for the bar chart. */
const byAirline = [87, 92, 78, 55] as const;

/** What `query_recent_disruptions` returns: the first five by default, or only one type. */
const recent = (type?: 'cancelled') => disruptions.filter((row) => !type || row.type === type).slice(0, 5);

export const dashboardScenario = {
  disruptions,
  trend,
  byAirline,

  /** The four stat cards of the example layout, in order, with their data. */
  stats: [
    { label: 'On-time %', value: '84.2%', delta: '+1.4%' },
    { label: 'Flights Today', value: '312', delta: '+8' },
    { label: 'Avg Delay', value: '12 min', delta: '-2 min' },
    { label: 'Load Factor', value: '78.5%', delta: '+0.6%' },
  ],
  trendTitle: 'On-time % Trend',
  airlineTitle: 'Flights by Airline',
  tableTitle: 'Recent Disruptions',
  columns: ['flight_number', 'type', 'minutes', 'route', 'date'] as const,
  /** The headings the example's data_grid view gives those columns. */
  columnLabels: ['Flight', 'Disruption', 'Minutes', 'Route', 'Date'] as const,
  trendSummary: 'May 2025 to April 2026. April: 84.2%.',
  airlineSummary: 'Daily flights for four airlines.',

  /** The six views, by the names the layout uses, registered by both apps. */
  registry: ['dashboard_grid', 'container', 'stat_card', 'line_chart', 'bar_chart', 'data_grid'] as const,

  /** Under the single card: where the first layout went. */
  replaceNote: 'The ten-element dashboard stays under the answer that asked for it.',

  /** The layout the agent sends for a single card. Checked by the example's validator. */
  singleCard: {
    root: 'flights_card',
    elements: {
      flights_card: {
        type: 'stat_card',
        props: {
          label: 'Flights Today',
          value: { $state: '/flights_today/value' },
          delta: { $state: '/flights_today/delta' },
        },
      },
    },
  },

  requests: [
    {
      id: 'build',
      label: 'Build the dashboard',
      message:
        'Show an airline operations dashboard with KPI cards, an on-time trend, flights by airline and recent disruptions.',
      calls: 'render_spec, query_airline_kpis, query_on_time_trend, query_flights_by_airline, query_recent_disruptions',
      then: null,
      rows: recent(),
      parts: {
        layout: { changed: true, detail: 'New: ten elements, from dashboard_grid down to the data_grid.' },
        state: { changed: true, detail: 'Filled by the four data tools. Each view shows a placeholder until its data arrives.' },
        registry: { changed: false, detail: 'The same six components the app registered.' },
      },
    },
    {
      id: 'filter',
      label: 'Filter to cancelled flights',
      message: 'Filter the recent disruptions to cancelled flights without changing the layout.',
      calls: 'query_recent_disruptions(type="cancelled")',
      then: null,
      rows: recent('cancelled'),
      parts: {
        layout: { changed: false, detail: 'The same ten elements. No render_spec call.' },
        state: { changed: true, detail: '/recent_disruptions goes from five rows to the three cancelled flights.' },
        registry: { changed: false, detail: 'The same six components the app registered.' },
      },
    },
    {
      id: 'replace',
      label: 'One card for today’s flights',
      message: 'Replace the layout with a single Flights today card.',
      calls: 'render_spec',
      then: 'then data tools only for the new components',
      rows: [],
      parts: {
        layout: { changed: true, detail: 'New: one stat_card. The first layout stays under the answer that asked for it.' },
        state: { changed: false, detail: 'The card reads /flights_today, which the first answer filled.' },
        registry: { changed: false, detail: 'The same six components the app registered.' },
      },
    },
  ] satisfies readonly {
    id: RequestId;
    label: string;
    message: string;
    calls: string;
    then: string | null;
    rows: readonly (typeof disruptions)[number][];
    parts: Record<Part, { changed: boolean; detail: string }>;
  }[],

  parts: [
    { id: 'layout', name: 'Layout', says: 'Which views appear and where' },
    { id: 'state', name: 'State', says: 'The values those views read' },
    { id: 'registry', name: 'Registry', says: 'The components your app allows' },
  ] satisfies readonly { id: Part; name: string; says: string }[],

  /** Figure 2: the backup cleanup's three surfaces. */
  surfaces: {
    prompt: askScenario.prompt,
    tableTitle: '5 of 8 backups are older than 90 days',
    rows: askScenario.inventory.filter((row) => row.created <= '2026-06-07'),
    pending: askScenario.deletable,
    panelTitle: askScenario.panelTitle,
    reason: askScenario.reason,
    accept: {
      label: askScenario.answers.accept.label,
      result: askScenario.answers.accept.result,
      summary: 'Deleted the three backups in the decision. 86.5 GB freed, five left.',
    },
    ignore: {
      label: askScenario.answers.ignore.label,
      result: askScenario.answers.ignore.result,
      summary: 'Nothing was deleted. All eight backups are still there.',
    },
  },
} as const;
