import { dirname, join } from 'node:path';
import type { AimockHandle, AimockStartOptions } from './aimock-runner';

export interface AimockLaunch {
  startOptions: AimockStartOptions;
  /** Value for the spawned backend's OPENAI_API_KEY. Record mode proxies
   * upstream, so the auth header must be real; replay never leaves the mock. */
  openaiApiKey: string;
  /** Value for the spawned backend's TYPESAFE_API_KEY (System One decisions).
   * Replay uses a placeholder; record passes the caller's key through and
   * stays unset without one, so chat-only recordings need no decision key. */
  typesafeApiKey: string | undefined;
}

/**
 * Resolve replay-vs-record from the environment, the same contract the
 * examples/chat harness established: AIMOCK_MODE=record flips the proxy on,
 * AIMOCK_RECORD_DIR overrides the capture location (default: a sibling
 * `.aimock-recordings/` next to the fixtures dir).
 */
export function resolveAimockLaunch(fixturesDir: string): AimockLaunch {
  const mode = process.env['AIMOCK_MODE'];
  if (mode !== undefined && mode !== 'record' && mode !== 'replay') {
    // A typo (`Record`, `recording`, ...) would otherwise silently replay
    // against stale fixtures while the operator believes they are recording.
    console.warn(`[aimock-harness] unrecognized AIMOCK_MODE="${mode}" — falling back to replay`);
  }
  if (mode === 'record') {
    if (!process.env['OPENAI_API_KEY']) {
      throw new Error(
        '[aimock-harness] AIMOCK_MODE=record requires OPENAI_API_KEY — the record proxy forwards requests to the live provider.',
      );
    }
    return {
      startOptions: {
        mode: 'record',
        recordDir: process.env['AIMOCK_RECORD_DIR'] ?? join(dirname(fixturesDir), '.aimock-recordings'),
      },
      openaiApiKey: process.env['OPENAI_API_KEY'],
      typesafeApiKey: process.env['TYPESAFE_API_KEY'],
    };
  }
  return {
    startOptions: { mode: 'replay', fixturePath: fixturesDir },
    openaiApiKey: 'test-not-used',
    typesafeApiKey: 'test-not-used',
  };
}

/**
 * Environment for a spawned backend: both its chat model (OpenAI) and its
 * decision model (System One) target aimock.
 */
export function backendModelEnv(
  aimock: Pick<AimockHandle, 'url' | 'baseUrl'>,
  launch: Pick<AimockLaunch, 'openaiApiKey' | 'typesafeApiKey'>,
  base: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  return {
    ...base,
    OPENAI_BASE_URL: aimock.baseUrl,
    OPENAI_API_KEY: launch.openaiApiKey,
    ...decisionModelEnv(aimock, launch),
  };
}

/**
 * The decision model (System One) half of a spawned backend's environment.
 * TYPESAFE_API_KEY is left out when record mode has no key, so the backend
 * inherits nothing and chat-only recordings need no decision key.
 */
export function decisionModelEnv(
  aimock: Pick<AimockHandle, 'url'>,
  launch: Pick<AimockLaunch, 'typesafeApiKey'>,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { TYPESAFE_BASE_URL: aimock.url };
  if (launch.typesafeApiKey !== undefined) env['TYPESAFE_API_KEY'] = launch.typesafeApiKey;
  return env;
}
