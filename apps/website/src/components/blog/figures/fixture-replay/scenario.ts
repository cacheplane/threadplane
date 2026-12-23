/**
 * Every value the fixture replay post's figures show.
 *
 * Figure 1 replays the two UA123 entries from
 * `cockpit/chat/tool-calls/angular/e2e/fixtures/c-tool-calls.json` in the
 * file's order and swapped. `scenario.spec.ts` runs both orders through
 * aimock's own `matchFixture`.
 *
 * Figure 2 reuses the subgraphs post's run of `cockpit/langgraph/subgraphs`.
 * The Threadplane row is that post's transcript, checked against the real
 * LangGraph session in ../subgraphs/scenario.spec.ts. The merging row is a
 * sketch of a consumer that appends child tokens to the transcript until the
 * parent's next state replaces it.
 */
import { subgraphsScenario } from '../subgraphs/scenario';

export type Order = 'file' | 'swapped';
export type Consumer = 'merging' | 'threadplane';
export type Check = 'end' | 'every';

const question = "What's the status of UA123?";

export const fixtureScenario = {
  file: 'cockpit/chat/tool-calls/angular/e2e/fixtures/c-tool-calls.json',
  question,
  tool: 'lookup_flight',
  /** The start of the text the continuation entry answers with. */
  finalText: 'I looked up UA123 using lookup_flight. Status: on time.',
  entries: {
    continuation: { match: '{ "userMessage": "What\'s the status of UA123?", "hasToolResult": true }', answers: 'The final answer' },
    first: { match: '{ "userMessage": "What\'s the status of UA123?" }', answers: 'A lookup_flight call' },
  },
  orders: [
    { id: 'file', label: 'As the file orders them' },
    { id: 'swapped', label: 'Swapped' },
  ] satisfies { id: Order; label: string }[],
  /** What each request gets back, by order. Three rounds shown; the swap never ends. */
  rounds: {
    file: [
      { request: 'Your question', matched: 'first', reply: 'Calls lookup_flight' },
      { request: 'Your question + the tool result', matched: 'continuation', reply: 'Answers: “Status: on time.”' },
    ],
    swapped: [
      { request: 'Your question', matched: 'first', reply: 'Calls lookup_flight' },
      { request: 'Your question + the tool result', matched: 'first', reply: 'Calls lookup_flight again' },
      { request: 'Your question + two tool results', matched: 'first', reply: 'Calls lookup_flight again' },
    ],
  },
  outcomes: {
    file: 'The run finishes after two model calls.',
    swapped: 'The run never finishes, and nothing errors.',
  },

  consumers: [
    { id: 'merging', label: 'A consumer that merges child tokens (a sketch)' },
    { id: 'threadplane', label: 'Threadplane’s session' },
  ] satisfies { id: Consumer; label: string }[],
  checks: [
    { id: 'end', label: 'Assert once, at the end' },
    { id: 'every', label: 'Assert on every frame' },
  ] satisfies { id: Check; label: string }[],
  frames: subgraphsScenario.steps.map((step) => step.event),
  /** Whether the transcript shows the child's brief after each frame. */
  briefShown: {
    merging: [false, false, true, true, false, false, false, false],
    threadplane: subgraphsScenario.steps.map((step) =>
      step.transcript.own.some((bubble) => bubble.text === subgraphsScenario.brief),
    ),
  },
  checkedHint: '(checked)',
  assertion: 'No message contains “one state snapshot per super-step”.',
  results: {
    merging: { end: 'Passes', every: 'Fails at frame 3' },
    threadplane: { end: 'Passes', every: 'Passes' },
  },
} as const;

export type FixtureScenario = typeof fixtureScenario;
