import Anthropic from '@anthropic-ai/sdk';
import { loadFixturesFromDir } from 'aimock';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveChatAimockLaunch } from './aimock-mode';
import { startAimock, type AimockHandle } from './aimock-runner';

const fixtures = resolve(__dirname, '../../../examples/chat/angular/e2e/fixtures');

describe('chat example replay', () => {
  let mock: AimockHandle | undefined;

  beforeEach(() => {
    vi.stubEnv('AIMOCK_MODE', 'replay');
    vi.stubEnv('THREADPLANE_CHAT_PROVIDER', 'anthropic');
    vi.stubEnv('OPENAI_API_KEY', 'caller-openai');
    vi.stubEnv('OPENAI_API_BASE', 'https://caller.invalid');
    vi.stubEnv('OPENAI_CUSTOM_HEADERS', 'Authorization: caller-token');
    vi.stubEnv('OPENAI_PROXY', 'https://caller.invalid');
    vi.stubEnv('ANTHROPIC_API_KEY', 'caller-anthropic');
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'caller-token');
    vi.stubEnv('ANTHROPIC_BASE_URL', 'https://caller.invalid');
    vi.stubEnv('ANTHROPIC_API_URL', 'https://caller.invalid');
    vi.stubEnv('ANTHROPIC_CUSTOM_HEADERS', 'x-api-key: caller-token');
    vi.stubEnv('ANTHROPIC_WEBHOOK_SIGNING_KEY', 'caller-key');
    vi.stubEnv('LANGSMITH_GATEWAY', 'https://caller.invalid');
    vi.stubEnv('LANGSMITH_TRACING', 'true');
    vi.stubEnv('LANGCHAIN_TRACING_V2', 'true');
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await mock?.stop();
    mock = undefined;
  });

  it('runs the same graph without loading local .env overrides', () => {
    vi.stubEnv('UV_ENV_FILE', 'caller.env');
    const launch = resolveChatAimockLaunch(fixtures);
    const read = (file: string) =>
      JSON.parse(readFileSync(resolve(__dirname, '../../../examples/chat/python', file), 'utf8'));
    const config = read('langgraph.json');
    delete config.env;
    expect(read(launch.langgraphConfig)).toEqual(config);
    const url = 'http://127.0.0.1:4010';
    const env = launch.backendEnv({ url, baseUrl: url + '/v1' });
    expect(env['UV_ENV_FILE']).toBeUndefined();
    expect(env['UV_NO_ENV_FILE']).toBe('1');
  });

  it('defaults to OpenAI and keeps both providers on the mock with placeholder credentials', () => {
    vi.stubEnv('THREADPLANE_CHAT_PROVIDER', undefined);
    const launch = resolveChatAimockLaunch(fixtures);
    const url = 'http://127.0.0.1:4010';
    const env = launch.backendEnv({ url, baseUrl: url + '/v1' });
    expect(env).toMatchObject({
      THREADPLANE_CHAT_PROVIDER: 'openai',
      OPENAI_BASE_URL: url + '/v1',
      OPENAI_API_BASE: url + '/v1',
      OPENAI_API_KEY: 'test-not-used',
      ANTHROPIC_BASE_URL: url,
      ANTHROPIC_API_URL: url,
      ANTHROPIC_API_KEY: 'test-not-used',
      LANGSMITH_TRACING: 'false',
      LANGCHAIN_TRACING_V2: 'false',
    });
    for (const child of [env, launch.frontendEnv]) {
      for (const key of [
        'OPENAI_PROXY', 'OPENAI_CUSTOM_HEADERS', 'ANTHROPIC_AUTH_TOKEN',
        'ANTHROPIC_CUSTOM_HEADERS', 'ANTHROPIC_WEBHOOK_SIGNING_KEY', 'LANGSMITH_GATEWAY',
      ]) {
        expect(child[key]).toBeUndefined();
      }
    }
    expect(launch.frontendEnv['OPENAI_API_KEY']).toBeUndefined();
    expect(launch.frontendEnv['ANTHROPIC_API_KEY']).toBeUndefined();
  });

  it('refuses an external base URL in replay', () => {
    const launch = resolveChatAimockLaunch(fixtures);
    const url = 'https://caller.invalid';
    expect(() => launch.backendEnv({ url, baseUrl: url + '/v1' })).toThrow(/loopback/i);
  });

  it('preserves explicit OpenAI recording and accepts a restricted child environment', () => {
    vi.stubEnv('AIMOCK_MODE', 'record');
    const launch = resolveChatAimockLaunch(fixtures, 'openai');
    const url = 'http://127.0.0.1:4010';
    const env = launch.backendEnv({ url, baseUrl: url + '/v1' }, { PATH: '/bin' });
    expect(launch.startOptions.mode).toBe('record');
    expect(env).toMatchObject({
      PATH: '/bin',
      THREADPLANE_CHAT_PROVIDER: 'openai',
      OPENAI_API_KEY: 'caller-openai',
    });
    expect(env['ANTHROPIC_API_KEY']).toBeUndefined();
  });

  it('rejects an unknown provider before starting the mock', () => {
    vi.stubEnv('THREADPLANE_CHAT_PROVIDER', 'anthrpoic');
    expect(() => resolveChatAimockLaunch(fixtures)).toThrow('THREADPLANE_CHAT_PROVIDER');
  });

  it('rejects Anthropic recording even if the host has provider keys', () => {
    vi.stubEnv('AIMOCK_MODE', 'record');
    expect(() => resolveChatAimockLaunch(fixtures)).toThrow(/anthropic.*replay/i);
  });

  async function client() {
    const launch = resolveChatAimockLaunch(fixtures);
    expect(launch.startOptions).toEqual({ mode: 'replay', fixturePath: fixtures });
    mock = await startAimock(launch.startOptions);
    const env = launch.backendEnv(mock);
    expect(env['THREADPLANE_CHAT_PROVIDER']).toBe('anthropic');
    expect(env['ANTHROPIC_BASE_URL']).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(env['ANTHROPIC_API_KEY']).toBe('test-not-used');
    return new Anthropic({
      baseURL: env['ANTHROPIC_BASE_URL'],
      apiKey: env['ANTHROPIC_API_KEY'],
      authToken: null,
      maxRetries: 0,
    });
  }

  const options = { model: 'fixture-model', max_tokens: 512 };

  it('serves the greeting through both SDK response modes', async () => {
    const sdk = await client();
    const request = { ...options, messages: [{ role: 'user' as const, content: 'say hi briefly' }] };
    const reply = await sdk.messages.create(request);
    expect(reply.content).toMatchObject([{ type: 'text', text: 'Hi! How can I help?' }]);
    expect(await sdk.messages.stream(request).finalText()).toBe('Hi! How can I help?');
  });

  it('matches the continuation after a streamed tool call and its tool result', async () => {
    const sdk = await client();
    const user = { role: 'user' as const, content: 'cite your sources on angular signals' };
    const reply = await sdk.messages.stream({ ...options, messages: [user] }).finalMessage();
    const call = reply.content[0];
    expect(call).toMatchObject({ type: 'tool_use', name: 'search_documents' });
    if (call.type !== 'tool_use') throw new Error('Missing tool call');
    const answer = await sdk.messages.stream({
      ...options,
      messages: [
        user,
        { role: 'assistant', content: [call] },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: call.id, content: 'Signals' }] },
      ],
    }).finalText();
    expect(answer).toContain('[^ng-signals-overview]');
  });

  const toolPrompts = loadFixturesFromDir(fixtures).flatMap(({ match, response }) => {
    if (match.hasToolResult || match.systemMessage || typeof match.userMessage !== 'string') return [];
    if (!('toolCalls' in response) || !response.toolCalls?.length) return [];
    return [{ prompt: match.userMessage, name: response.toolCalls[0].name }];
  });

  it.each(toolPrompts)('replays $name for the answer and text for its title ($prompt)', async ({ prompt, name }) => {
    const sdk = await client();
    const messages = [{ role: 'user' as const, content: prompt }];
    const title = await sdk.messages.create({
      ...options, messages, system: 'In 3-5 words, summarize what the user is asking about.',
    });
    expect(title.content).toMatchObject([{ type: 'text', text: expect.stringMatching(/\S/) }]);
    const reply = await sdk.messages.create({ ...options, messages });
    expect(reply.content).toMatchObject([{ type: 'tool_use', name }]);
  });

  it('returns a local fixture miss for an unmatched message', async () => {
    const sdk = await client();
    await expect(sdk.messages.create({
      ...options,
      messages: [{ role: 'user', content: 'unmatched chat request' }],
    })).rejects.toMatchObject({ status: 404, message: expect.stringContaining('No fixture matched') });
  });
});
