import { resolve } from 'node:path';
import { portsFor } from '../../../../../cockpit/ports.mjs';
import { createGlobalSetup } from '@threadplane-internal/e2e-harness';

const ports = portsFor('cockpit-langgraph-decisions-angular');

// Replay serves the chat model from fixtures/*.json and the decision model
// from fixtures/decisions/*.json. Record mode (AIMOCK_MODE=record) writes both
// under ../.aimock-recordings/ instead.
const setup = createGlobalSetup({
  langgraphCwd: 'cockpit/langgraph/decisions/python',
  langgraphPort: ports.langgraph,
  angularProject: 'cockpit-langgraph-decisions-angular',
  angularPort: ports.angular,
  fixturesDir: resolve(__dirname, 'fixtures'),
});

export default async function globalSetup(): Promise<void> {
  await setup();
  const harness = globalThis.__AIMOCK_HARNESS_STATE__?.get('cockpit-langgraph-decisions-angular');
  if (!harness) throw new Error('Decisions harness did not start');
  // Playwright forwards setup environment changes to workers. The specs read
  // the mock server's request journal to see which tools each chat-model
  // request carried.
  process.env['DECISIONS_AIMOCK_URL'] = `http://127.0.0.1:${harness.aimock.port}`;
}
