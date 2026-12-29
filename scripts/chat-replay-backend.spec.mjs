import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createAimockBackend } from './react-cockpit/aimock-backend.mjs';

vi.mock('node:child_process', async (original) => ({
  ...await original(),
  spawn: vi.fn(() => ({ exitCode: null, stdout: { on() {} }, stderr: { on() {} } })),
}));
vi.mock('aimock', () => ({
  LLMock: class {
    url = 'http://127.0.0.1:5342';
    addFixturesFromJSON() {}
    async start() {}
    async stop() {}
  },
}));

beforeEach(() => {
  // The initial stale-server check misses, then the fake child is ready.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(Error('unbound')).mockResolvedValue({ ok: true }));
  vi.stubEnv('THREADPLANE_CHAT_PROVIDER', undefined);
  vi.stubEnv('AIMOCK_MODE', 'replay');
  vi.stubEnv('OPENAI_API_KEY', 'caller-key');
  vi.stubEnv('OPENAI_API_BASE', 'https://caller.invalid');
  vi.stubEnv('OPENAI_CUSTOM_HEADERS', 'Authorization: caller-token');
  vi.stubEnv('ANTHROPIC_API_KEY', 'caller-key');
  vi.stubEnv('ANTHROPIC_BASE_URL', 'https://caller.invalid');
  vi.stubEnv('ANTHROPIC_API_URL', 'https://caller.invalid');
  vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'caller-token');
  vi.stubEnv('LANGSMITH_TRACING', 'true');
  vi.stubEnv('UV_ENV_FILE', 'untrusted.env');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function launch(python) {
  const backend = createAimockBackend({
    root: resolve(import.meta.dirname, '..'),
    backend: {
      kind: 'aimock-langgraph', python, langgraphPort: 5341,
      fixtures: 'examples/chat/angular/e2e/fixtures',
    },
  });
  try {
    await backend.ensure();
    return spawn.mock.calls[0];
  } finally {
    await backend.close();
  }
}

it.each([undefined, 'openai', 'anthropic'])('isolates React chat and transcript replay with provider %s', async (provider) => {
  vi.stubEnv('THREADPLANE_CHAT_PROVIDER', provider);
  const [command, args, { cwd, env }] = await launch('examples/chat/python');
  expect(command).toBe('uv');
  expect(args).toContain('--config');
  const config = args[args.indexOf('--config') + 1];
  expect(config).toBe('langgraph.replay.json');
  expect(JSON.parse(readFileSync(resolve(cwd, config), 'utf8'))).not.toHaveProperty('env');
  expect(env).toMatchObject({
    THREADPLANE_CHAT_PROVIDER: provider ?? 'openai',
    OPENAI_BASE_URL: 'http://127.0.0.1:5342/v1',
    OPENAI_API_BASE: 'http://127.0.0.1:5342/v1',
    OPENAI_API_KEY: 'test-not-used',
    ANTHROPIC_API_KEY: 'test-not-used',
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:5342',
    ANTHROPIC_API_URL: 'http://127.0.0.1:5342',
    LANGSMITH_TRACING: 'false',
    UV_NO_ENV_FILE: '1',
  });
  expect(env.UV_ENV_FILE).toBeUndefined();
  expect(env.OPENAI_CUSTOM_HEADERS).toBeUndefined();
  expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
});

it.each(['', 'unknown'])('rejects provider "%s" before starting LangGraph', async (provider) => {
  vi.stubEnv('THREADPLANE_CHAT_PROVIDER', provider);
  await expect(launch('examples/chat/python').then(() => undefined)).rejects.toThrow('THREADPLANE_CHAT_PROVIDER');
  expect(spawn.mock.calls.length).toBe(0);
});

it.each(['record', 'unknown'])('rejects mode "%s" before starting LangGraph', async (mode) => {
  vi.stubEnv('AIMOCK_MODE', mode);
  await expect(launch('examples/chat/python').then(() => undefined)).rejects.toThrow(/replay/i);
  expect(spawn.mock.calls.length).toBe(0);
});

it('keeps the existing cockpit launch independent of canonical chat settings', async () => {
  vi.stubEnv('THREADPLANE_CHAT_PROVIDER', 'unknown');
  const [, args] = await launch('cockpit/langgraph/streaming/python');
  expect(args).toEqual(['run', 'langgraph', 'dev', '--port', '5341', '--no-browser', '--no-reload']);
});
