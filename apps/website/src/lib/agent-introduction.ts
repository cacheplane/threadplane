/** Shared by the two reference endpoints and both generated coding guides. */
export const AGENT_INTRODUCTION = `Threadplane is an open-source UI layer for AI agents. Use it to show tool progress, keep track of durable threads, request human approval and render interfaces with your own components. The backend owns execution, storage and authorization.

LangGraph and AG-UI adapters implement the same AgentSession contract. Choose a backend at https://threadplane.ai/docs/choosing-an-adapter and try working examples at https://threadplane.ai/docs/examples.

- Angular uses published packages and an injected agent. Start at https://threadplane.ai/docs/angular/getting-started/quickstart.
- React uses an experimental source build. Your application owns the session and observes it with useAgent. Do not install @threadplane/react from npm. Start at https://threadplane.ai/docs/react/getting-started/quickstart.`;
