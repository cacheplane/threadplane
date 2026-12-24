/**
 * Every value the subgraphs post's figures show.
 *
 * Figure 1 steps through one run of `cockpit/langgraph/subgraphs`, whose
 * research child is a compiled graph added as a plain node, with its own
 * state schema. The question, topic, brief and answer are that example's
 * recorded e2e fixtures. The "shared state" variant is a sketch of the same
 * graph with the child on the parent's `messages` key; no example ships it.
 *
 * `scenario.spec.ts` feeds both variants through the real
 * `@threadplane/langgraph` session and compares every field shown here.
 */

export type Schema = 'own' | 'shared';

export interface Bubble {
  role: 'user' | 'assistant';
  text: string;
}

export interface SubgraphStep {
  id: string;
  /** The stream event, as the wire names it. */
  event: string;
  /** What it means. */
  note: string;
  status: 'running' | 'idle';
  transcript: Record<Schema, readonly Bubble[]>;
  subagents: string;
}

const question = 'How does LangGraph checkpointing work?';
const topic = 'LangGraph checkpointing: what a checkpointer persists and when';
const brief =
  '- A checkpointer writes one state snapshot per super-step.\n- Snapshots are keyed by thread_id, so each conversation replays independently.\n- Interrupts resume from the snapshot taken immediately before the pause.\n- InMemorySaver is for development; Postgres and SQLite savers persist across restarts.';
const answer =
  "Checkpointing saves your graph's state as it runs, so a conversation can pause and pick up exactly where it left off. Each thread gets its own history, and durable savers keep it around across restarts.";

const user: Bubble = { role: 'user', text: question };
const briefBubble: Bubble = { role: 'assistant', text: brief };
const answerBubble: Bubble = { role: 'assistant', text: answer };
const same = (bubbles: readonly Bubble[]) => ({ own: bubbles, shared: bubbles });

export const subgraphsScenario = {
  question,
  topic,
  brief,
  answer,
  /** A line of the brief the example's e2e uses to prove it never reaches the transcript. */
  briefMarker: 'one state snapshot per super-step',
  namespace: 'research:<task id>',
  toolNamespace: 'tools:<task id>',
  schemas: [
    { id: 'own', label: 'Child has its own schema (the example)' },
    { id: 'shared', label: 'Child shares messages (a sketch)' },
  ] satisfies { id: Schema; label: string }[],
  steps: [
    {
      id: 'submit',
      event: 'agent.submit(question)',
      note: 'Your question goes out, and the run starts.',
      status: 'running',
      transcript: same([user]),
      subagents: 'none',
    },
    {
      id: 'orchestrate',
      event: 'values',
      note: 'The parent’s router picks a topic. Nothing new to show.',
      status: 'running',
      transcript: same([user]),
      subagents: 'none',
    },
    {
      id: 'child-tokens',
      event: 'messages|research:<task id>',
      note: 'The child streams its brief under its own namespace.',
      status: 'running',
      transcript: same([user]),
      subagents: 'research · running · 1 message',
    },
    {
      id: 'child-values',
      event: 'values|research:<task id>',
      note: 'The child’s graph is finished. The run isn’t: a namespaced event never ends it.',
      status: 'running',
      transcript: same([user]),
      subagents: 'research · running · 1 message',
    },
    {
      id: 'research-node',
      event: 'values',
      note: 'The parent’s research node finishes, and its state comes back to the parent.',
      status: 'running',
      transcript: { own: [user], shared: [user, briefBubble] },
      subagents: 'research · running · 1 message',
    },
    {
      id: 'answer-tokens',
      event: 'messages',
      note: 'The parent’s answer node streams the reply.',
      status: 'running',
      transcript: { own: [user, answerBubble], shared: [user, briefBubble, answerBubble] },
      subagents: 'research · running · 1 message',
    },
    {
      id: 'answer-values',
      event: 'values',
      note: 'The parent’s final state.',
      status: 'running',
      transcript: { own: [user, answerBubble], shared: [user, briefBubble, answerBubble] },
      subagents: 'research · running · 1 message',
    },
    {
      id: 'closed',
      event: 'The stream closes',
      note: 'The run is done, and the child settles with it.',
      status: 'idle',
      transcript: { own: [user, answerBubble], shared: [user, briefBubble, answerBubble] },
      subagents: 'research · complete · 1 message',
    },
  ] satisfies SubgraphStep[],
  /**
   * Figure 2: two `task` calls in flight and one child streaming under
   * `tools:<task id>`. The descriptions are modeled on the cockpit subagents
   * example's fixtures, which name the argument `task_description`; the
   * ladder reads a `description` argument.
   */
  calls: [
    { id: 'call-1', type: 'booking', description: 'Booking LAX to JFK' },
    { id: 'call-2', type: 'itinerary', description: 'Itinerary LAX to JFK' },
  ],
  attributions: [
    {
      id: 'binding',
      label: 'The graph announces it',
      calls: 2,
      binding: 'call-2',
      firstMessage: null,
      chip: 'binding → call-2',
      relatedTo: 'call-2',
      card: 'itinerary · Itinerary LAX to JFK',
      why: 'A threadplane.subagent_binding event paired the namespace with call-2.',
    },
    {
      id: 'description',
      label: 'Its first message is a call’s description',
      calls: 2,
      binding: null,
      firstMessage: 'Itinerary LAX to JFK',
      chip: 'first message: Itinerary LAX to JFK',
      relatedTo: 'call-2',
      card: 'itinerary · Itinerary LAX to JFK',
      why: 'The child’s first message matches exactly one open call’s description.',
    },
    {
      id: 'one-open',
      label: 'Only one call is open',
      calls: 1,
      binding: null,
      firstMessage: null,
      chip: null,
      relatedTo: 'call-1',
      card: 'booking · Booking LAX to JFK',
      why: 'Exactly one unrelated call is still pending or running.',
    },
    {
      id: 'ambiguous',
      label: 'Two calls, nothing to tell them apart',
      calls: 2,
      binding: null,
      firstMessage: null,
      chip: null,
      relatedTo: null,
      card: 'tools · no tool call',
      why: 'Arrival order isn’t dispatch order, so the child stays unrelated and is named by its node.',
    },
  ],
} as const;

export type SubgraphsScenario = typeof subgraphsScenario;
