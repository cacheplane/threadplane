import { spawn, type ChildProcess } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';
import { startAimock, type AimockHandle } from './aimock-runner';
import { resolveAimockLaunch } from '@threadplane-internal/e2e-harness';
import { freePort } from './process-utils';

const LANGGRAPH_PORT = 2024;
const ANGULAR_PORT = 4200;

interface SharedState {
  aimock: AimockHandle;
  langgraph: ChildProcess;
  angular: ChildProcess;
}

declare global {
  // eslint-disable-next-line no-var
  var __AIMOCK_E2E_STATE__: SharedState | undefined;
}

const REPO_ROOT = resolve(__dirname, '../../../..');
const FIXTURE_PATH = process.env.AIMOCK_FIXTURE
  ? resolve(__dirname, process.env.AIMOCK_FIXTURE)
  : resolve(__dirname, 'fixtures');

async function waitForPort(url: string, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404) return;
    } catch {
      // ignored — server not up yet
    }
    await delay(500);
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

export default async function globalSetup(): Promise<void> {
  // Recover from a prior run that left an orphaned server bound to our ports
  // (teardown skipped on a hard kill, or a child outliving its parent). Without
  // this, `waitForPort` below would bind to the STALE server and silently test
  // the old bundle. See process-utils.freePort.
  freePort(LANGGRAPH_PORT);
  freePort(ANGULAR_PORT);

  // Mode/key resolution is shared with the cockpit factories; passing
  // FIXTURE_PATH keeps the AIMOCK_FIXTURE override flowing through in replay.
  const launch = resolveAimockLaunch(FIXTURE_PATH);
  const aimock = await startAimock(launch.startOptions);
  // eslint-disable-next-line no-console
  console.log(`[aimock-e2e] fixture server listening at ${aimock.baseUrl}`);
  // Specs that count model requests read the fixture server's journal
  // (`GET /__aimock/journal`); workers inherit this from the setup process.
  process.env['EXAMPLES_CHAT_AIMOCK_URL'] = aimock.url;

  const langgraph = spawn(
    'uv',
    ['run', 'langgraph', 'dev', '--port', String(LANGGRAPH_PORT), '--no-browser'],
    {
      cwd: resolve(REPO_ROOT, 'examples/chat/python'),
      env: {
        ...process.env,
        OPENAI_BASE_URL: aimock.baseUrl,
        OPENAI_API_KEY: launch.openaiApiKey,
      },
      stdio: 'pipe',
      // Lead its own process group so teardown can reap uvicorn (the real
      // port-holder), not just the `uv`/`langgraph` parent.
      detached: true,
    },
  );
  langgraph.stdout?.on('data', (b) => process.stdout.write(`[langgraph] ${b}`));
  langgraph.stderr?.on('data', (b) => process.stderr.write(`[langgraph] ${b}`));

  await waitForPort(`http://localhost:${LANGGRAPH_PORT}/ok`, 60_000);
  // eslint-disable-next-line no-console
  console.log('[aimock-e2e] langgraph ready on :2024');

  const angular = spawn(
    'npx',
    ['nx', 'serve', 'examples-chat-angular', '--port', String(ANGULAR_PORT)],
    {
      cwd: REPO_ROOT,
      env: { ...process.env },
      stdio: 'pipe',
      // Lead its own process group so teardown can reap the underlying Angular
      // build server (the real port-holder), not just the `nx`/`npx` parent.
      detached: true,
    },
  );
  angular.stdout?.on('data', (b) => process.stdout.write(`[angular] ${b}`));
  angular.stderr?.on('data', (b) => process.stderr.write(`[angular] ${b}`));

  await waitForPort(`http://localhost:${ANGULAR_PORT}/`, 120_000);
  // eslint-disable-next-line no-console
  console.log('[aimock-e2e] angular ready on :4200');

  globalThis.__AIMOCK_E2E_STATE__ = { aimock, langgraph, angular };
}
