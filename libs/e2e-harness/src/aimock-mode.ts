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

/** Drop inherited credentials, gateway URLs, custom headers and provider proxies. */
function withoutModelSettings(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(base).filter(
      ([name]) => name !== 'UV_ENV_FILE' && !/^(OPENAI|ANTHROPIC|LANGCHAIN|LANGSMITH)_/i.test(name),
    ),
  );
}

/** Only the chat example selects a provider. Recording still uses the OpenAI proxy. */
export function resolveChatAimockLaunch(
  fixturesDir: string,
  provider = process.env['THREADPLANE_CHAT_PROVIDER'] ?? 'openai',
) {
  if (provider !== 'openai' && provider !== 'anthropic') {
    throw new Error('[aimock-harness] THREADPLANE_CHAT_PROVIDER must be openai or anthropic');
  }
  if (provider === 'anthropic' && process.env['AIMOCK_MODE'] === 'record') {
    throw new Error('[aimock-harness] Anthropic supports replay only. Unset AIMOCK_MODE=record.');
  }
  const { startOptions, openaiApiKey } = resolveAimockLaunch(fixturesDir);
  return {
    startOptions,
    // langgraph dev loads a configured .env *over* the child environment.
    langgraphConfig: 'langgraph.replay.json',
    frontendEnv: withoutModelSettings(process.env),
    backendEnv(
      aimock: Pick<AimockHandle, 'url' | 'baseUrl'>,
      base: NodeJS.ProcessEnv = process.env,
    ): NodeJS.ProcessEnv {
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(aimock.url) || aimock.baseUrl !== aimock.url + '/v1') {
        throw new Error('[aimock-harness] Expected the loopback aimock server');
      }
      const env = {
        ...withoutModelSettings(base),
        UV_NO_ENV_FILE: '1',
        THREADPLANE_CHAT_PROVIDER: provider,
        OPENAI_BASE_URL: aimock.baseUrl,
        OPENAI_API_BASE: aimock.baseUrl,
        OPENAI_API_KEY: openaiApiKey,
      };
      if (startOptions.mode === 'record') return env;
      // Anthropic appends /v1/messages itself. Set both LangChain and SDK URLs.
      return {
        ...env,
        ANTHROPIC_BASE_URL: aimock.url,
        ANTHROPIC_API_URL: aimock.url,
        ANTHROPIC_API_KEY: 'test-not-used',
        LANGSMITH_TRACING: 'false',
        LANGCHAIN_TRACING_V2: 'false',
        LANGGRAPH_CLI_NO_ANALYTICS: '1',
        NO_PROXY: '127.0.0.1,localhost',
        no_proxy: '127.0.0.1,localhost',
      };
    },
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
