import {
  AG_UI_DEVTOOLS_SIGNALS,
  DEVTOOLS_ADAPTERS,
  devtoolsAvailable,
  dispatchDevtoolsReport,
  LANGGRAPH_DEVTOOLS_SIGNALS,
  MAX_EVENT_TYPE_LENGTH,
  newAgentId,
  now,
  optedOut,
  type DevtoolsAdapter,
} from './protocol.js';
import { ɵdevtoolsScriptedRuns } from './scripted-runs.js';

declare const process: { readonly env: { readonly NODE_ENV?: string } };

/** One session's connection to the AG-UI DevTools browser extension, in development only. */
export interface AgentSessionDevtools {
  /** Reports the fields that `cause` changed: their names, never their values. */
  report(cause: string, changed: readonly string[]): void;
  /** Takes the run DevTools armed to replace this session's next request, or null. */
  takeScriptedRun(): unknown | null;
}

/**
 * Connects one session to the AG-UI DevTools browser extension. A backend calls
 * it once per session with the adapter it is, such as `langgraph` or `ag-ui`.
 * It returns `undefined` when the page has opted out or DevTools does not know
 * the adapter.
 */
export type AgentDevtoolsFactory = (about: {
  readonly adapter: string;
}) => AgentSessionDevtools | undefined;

/**
 * Creates the devtools factory for one provider, or `undefined` in production
 * builds, outside a browser, or when the page set
 * `window.__THREADPLANE_DEVTOOLS_DISABLED__ = true`. Every session it serves
 * reports under one agent id and one `seq`, so a thread switch stays one agent.
 *
 * @internal Not a public API.
 */
export function ɵcreateDevelopmentTools(): AgentDevtoolsFactory | undefined {
  if (process.env.NODE_ENV !== 'production') return createFactory();
  return undefined;
}

function createFactory(): AgentDevtoolsFactory | undefined {
  if (!devtoolsAvailable()) return undefined;
  const agent = newAgentId();
  let seq = 0;
  return ({ adapter }) => {
    if (!isDevtoolsAdapter(adapter) || !devtoolsAvailable()) return undefined;
    const v = adapter === 'langgraph' ? 1 : 2;
    const vocabulary: ReadonlySet<string> = new Set(
      adapter === 'langgraph'
        ? LANGGRAPH_DEVTOOLS_SIGNALS
        : AG_UI_DEVTOOLS_SIGNALS
    );
    // Asked for now, not on the first run: this installs the page's arm
    // listener, and a run can be armed before the session starts one.
    const scriptedRuns = ɵdevtoolsScriptedRuns(adapter);
    return {
      report(cause, changed) {
        const tMs = now();
        const wrote = [...new Set(changed)].filter((name) =>
          vocabulary.has(name)
        );
        if (wrote.length === 0 || optedOut()) return;
        seq += 1;
        dispatchDevtoolsReport({
          v,
          agent,
          adapter,
          seq,
          eventType:
            typeof cause === 'string'
              ? cause.slice(0, MAX_EVENT_TYPE_LENGTH)
              : '',
          wrote,
          tMs,
        });
      },
      takeScriptedRun: () => scriptedRuns?.take() ?? null,
    };
  };
}

function isDevtoolsAdapter(adapter: string): adapter is DevtoolsAdapter {
  return (DEVTOOLS_ADAPTERS as readonly string[]).includes(adapter);
}
