import { createAgentRef } from '@threadplane/angular';
import type { AgentDecision, ToolContract } from '@threadplane/core';
import type { LangGraphSession } from '@threadplane/langgraph';

/**
 * State of the LangGraph decisions graph as `agent.state()` reports it
 * (mirrors the Python TypedDict in
 * cockpit/langgraph/decisions/python/src/graph.py).
 *
 * The graph's `messages` channel is not part of it: the transcript is
 * `agent.messages()`.
 * `client_tools` carries the browser-declared component catalog.
 * `decisions` holds the decision records; the session also publishes them as
 * `agent.decisions()`.
 * `offered` names the components the chat model could call this turn.
 */
export interface DecisionsState {
  client_tools?: { name: string; description?: string }[];
  decisions?: AgentDecision[];
  offered?: string[];
}

/** The session behind the decisions agent, with its state typed. */
export type DecisionsSession = LangGraphSession<
  Record<string, ToolContract>,
  DecisionsState
>;

/** Typed DI ref for the decisions LangGraph agent. */
export const DECISIONS_AGENT_REF =
  createAgentRef<DecisionsSession>('decisions');
