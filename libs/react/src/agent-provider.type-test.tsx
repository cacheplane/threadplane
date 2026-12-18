import type { AgentSession } from '@threadplane/core';
import { useAgent, useAgentSession } from './index.js';
import { Chat } from './chat/index.js';

interface BackendSession extends AgentSession {
  readonly backendOnly: string;
}

/** The provider's session goes anywhere a session is taken, with no type argument. */
export function ProvidedSessionUses() {
  const session = useAgentSession();
  const exact: AgentSession = session;
  const snapshot = useAgent(useAgentSession());
  const status: string = snapshot.status;
  // A session prop is optional, so its type includes `undefined`.
  const chat = <Chat session={useAgentSession()} />;
  const optional: AgentSession | undefined = useAgentSession();
  const nullable: AgentSession | null = useAgentSession();
  return { exact, status, chat, optional, nullable };
}

/** A backend's own session type is named, or taken from the annotation. */
export function BackendSessionUses() {
  const named = useAgentSession<BackendSession>();
  const field: string = named.backendOnly;
  const annotated: BackendSession = useAgentSession();
  const optional: BackendSession | undefined = useAgentSession();
  const optionalField: string | undefined = optional?.backendOnly;
  // @ts-expect-error The default session has no backend-only fields.
  const absent: string = useAgentSession().backendOnly;
  // @ts-expect-error A session is an object.
  useAgentSession<string>();
  return { field, annotated, optionalField, absent };
}
