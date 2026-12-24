// eslint-disable-next-line @nx/enforce-module-boundaries -- Shared aimock setup for the React cockpit examples.
import { reactAimockGlobalSetup } from '../../../../shared/react-aimock-setup';

// aimock replays the Angular example's fixtures, decisions/ included, into a
// real `langgraph dev`; the static server (webServer) proxies /api to it.
const setup = reactAimockGlobalSetup({ example: 'langgraph/decisions', port: 4633 });

export default async function globalSetup(): Promise<void> {
  await setup();
  const harness = globalThis.__AIMOCK_HARNESS_STATE__?.get('cockpit-langgraph-decisions-react');
  if (!harness) throw new Error('Decisions harness did not start');
  // Playwright forwards setup environment changes to workers. The specs read
  // the mock server's request journal to see which tools each chat-model
  // request carried.
  process.env['DECISIONS_AIMOCK_URL'] = `http://127.0.0.1:${harness.aimock.port}`;
}
