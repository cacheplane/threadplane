import { isDevMode } from '@angular/core';
import {
  createDevtoolsIdentity,
  DEVTOOLS_ADAPTERS,
  devtoolsAvailable,
  ɵcreateDevtoolsEmitter,
  type DevtoolsAdapter,
  type DevtoolsEmitter,
} from './devtools-emitter';
import { ɵdevtoolsScriptedRuns } from './devtools-scripted-runs';
declare const ngDevMode: boolean;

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
export type AgentDevtoolsFactory = (about: { readonly adapter: string }) => AgentSessionDevtools | undefined;

/**
 * Creates the devtools factory for one agent, or `undefined` in production
 * builds, outside a browser, or when the page set
 * `window.__THREADPLANE_DEVTOOLS_DISABLED__ = true`. Every session it serves
 * reports under one agent id and one `seq`, so a thread switch stays one agent.
 *
 * @internal Not a public API.
 */
export function ɵcreateDevelopmentTools(): AgentDevtoolsFactory | undefined {
  // Production builds define ngDevMode as false, which folds this branch away
  // (see scripts/verify-devtools-bundle.mjs).
  if ((typeof ngDevMode === 'undefined' || ngDevMode) && isDevMode()) {
    return createFactory();
  }
  return undefined;
}

function createFactory(): AgentDevtoolsFactory | undefined {
  if (!devtoolsAvailable()) return undefined;
  const identity = createDevtoolsIdentity();
  return ({ adapter }) => {
    if (!isDevtoolsAdapter(adapter)) return undefined;
    const emitter: DevtoolsEmitter | null = ɵcreateDevtoolsEmitter(adapter, identity);
    if (!emitter) return undefined;
    // Asked for now, not on the first run: this installs the page's arm
    // listener, and a run can be armed before the session starts one.
    const scriptedRuns = ɵdevtoolsScriptedRuns(adapter);
    return {
      report(cause, changed) {
        emitter.begin(cause);
        for (const name of changed) emitter.wrote(name);
        emitter.end();
      },
      takeScriptedRun: () => scriptedRuns?.take() ?? null,
    };
  };
}

function isDevtoolsAdapter(adapter: string): adapter is DevtoolsAdapter {
  return (DEVTOOLS_ADAPTERS as readonly string[]).includes(adapter);
}
