import type { Signal } from '@angular/core';
import type { AgentDecision } from '@threadplane/core';

/** The screen edge used to dock the chat debug panel. */
export type DockPosition = 'right' | 'bottom' | 'left';

/** One point in the agent's saved history, as the timeline reads it. */
export interface DebugAgentCheckpoint {
  readonly id?: string;
  readonly label?: string;
  readonly values?: Readonly<Record<string, unknown>>;
}

/**
 * The members of the injected `Agent` the debug panel reads. Structural, so
 * the panel takes any agent without importing the chat entry point.
 */
export interface DebugAgent {
  messages: Signal<readonly unknown[]>;
  status: Signal<string>;
  error: Signal<unknown>;
  toolCalls: Signal<readonly unknown[]>;
  /** Application state the backend last reported; undefined until it reports one. */
  state: Signal<unknown>;
  /**
   * The saved history the agent last loaded, oldest first; the timeline lists
   * it newest first. An empty list while the agent keeps a history and has
   * read none yet; undefined on an agent that keeps none.
   */
  checkpoints?: Signal<readonly DebugAgentCheckpoint[] | undefined>;
  /**
   * The model decisions recorded on the thread, oldest first. The Decisions
   * tab is shown when this is a list, empty included; undefined on an agent
   * whose session reports none.
   */
  decisions?: Signal<readonly AgentDecision[] | undefined>;
}

/** A debug agent whose history signal is known to exist. */
export interface DebugAgentWithHistory extends DebugAgent {
  checkpoints: Signal<readonly DebugAgentCheckpoint[] | undefined>;
}
