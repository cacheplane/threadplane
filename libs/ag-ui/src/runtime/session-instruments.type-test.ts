import type { AGUIEvent } from '@ag-ui/client';
import { createSession } from './create-session';
import type {
  SessionDevelopmentToolsFactory,
  SessionDevtools,
  SessionTelemetrySink,
} from './session-instruments';

const sink: SessionTelemetrySink = async ({ event, properties }) => {
  const transport: 'ag-ui' = properties.transport;
  const requestType:
    | 'submit'
    | 'resume'
    | 'retry'
    | 'regenerate'
    | 'edit'
    | 'client-tool-continuation'
    | undefined = properties.requestType;
  void [event, transport, requestType];
};
const devtools: SessionDevtools = {
  report: (cause: string, changed: readonly string[]) => void [cause, changed],
  takeScriptedRun: () => ({ events: [{ type: 'RUN_STARTED' }] }),
};
const session = createSession({
  url: 'https://agent.invalid',
  a2uiRendererCapabilities: {
    '1.0': {supportedCatalogIds: ['basic']},
  },
  telemetry: sink,
  reportOperationFailure: (code: 'unauthorized' | 'network_blocked') =>
    void code,
  devtools,
});
createSession({ url: 'https://agent.invalid', telemetry: false });
const release: (() => void) | undefined = session.onRawEvent?.(
  (event: AGUIEvent) => void event.type
);
void release;
createSession({
  url: 'u',
  // @ts-expect-error capabilities list catalog identifiers
  a2uiRendererCapabilities: { supportedCatalogIds: 'basic' },
});
// @ts-expect-error a sink is a function, or false to turn reporting off
createSession({ url: 'u', telemetry: true });
createSession({
  url: 'u',
  // @ts-expect-error a reporter is told a code, not an error
  reportOperationFailure: (error: Error) => void error,
});
createSession({
  url: 'u',
  // @ts-expect-error a scripted run has events
  devtools: { takeScriptedRun: () => ({ frames: [] }) },
});
// The shape a framework binding's factory has, which this package never imports.
declare const bindingTools: (about: { readonly adapter: string }) =>
  | {
      report(cause: string, changed: readonly string[]): void;
      takeScriptedRun(): unknown | null;
    }
  | undefined;
const developmentTools: SessionDevelopmentToolsFactory = bindingTools;
createSession({ url: 'u', developmentTools });
createSession({ url: 'u', developmentTools: bindingTools });
