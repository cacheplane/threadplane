import { createAgentRef, type Agent } from '@threadplane/angular';
import type { ToolContract } from '@threadplane/core';
import type { LangGraphSession } from '@threadplane/langgraph';

/** One itinerary stop as the graph state holds it. */
export interface DemoStateStop {
  id: string;
  day: number;
  place: string;
  note?: string;
  lat?: number;
  lng?: number;
}

/** Where the person left the controls of one interactive block. Plain JSON data. */
export type DemoBlockSettings = {
  readonly message: string;
  readonly block: number;
  readonly controls: readonly {
    readonly label: string;
    readonly value: number | boolean | string;
    /** How many messages the person sent after it last changed. */
    readonly saidSince?: number;
  }[];
  readonly shows: readonly string[];
};

/**
 * State shape for the canonical chat demo agent, as `agent.state()` reports
 * it. Mirrors the Python graph's `State` TypedDict in
 * `examples/chat/python/src/graph.py`, without `messages`: the session
 * publishes those as `agent.messages()`.
 */
export interface DemoState {
  model?: string | null;
  reasoning_effort?: string | null;
  gen_ui_mode?: string | null;
  /** Where the person left the controls of earlier blocks. Sent with a message, never saved. */
  answer_ui_settings?: DemoBlockSettings[];
  /** Enabled controls in the preceding reply, including untouched examples. */
  answer_ui_rendered?: {
    readonly message: string;
    readonly controls: readonly string[];
    readonly changed: boolean;
  };
  itinerary?: DemoStateStop[];
}

/** The LangGraph session behind the canonical demo agent. */
export type DemoSession = LangGraphSession<Record<string, ToolContract>, DemoState>;

/** The agent the demo shell and its routed modes share. */
export type DemoAgent = Agent<DemoSession>;

/**
 * Typed DI handle for the canonical demo agent.
 * Wire with `provideAgent(DEMO_AGENT_REF, { createSession: … })` and inject
 * with `injectAgent(DEMO_AGENT_REF)` to get `Agent<DemoSession>`.
 */
export const DEMO_AGENT_REF = createAgentRef<DemoSession>('demo');
