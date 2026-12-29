import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import replies from './fixtures/provider-smoke.json';
import { providerSmoke } from './provider-smoke';

const providers = ['anthropic', 'openai'] as const;

describe('provider connectivity', () => {
  const send = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubGlobal('fetch', send);
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-anthropic');
    vi.stubEnv('OPENAI_API_KEY', 'test-openai');
  });
  afterEach(() => {
    send.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('replays both response formats by default even if keys are present', async () => {
    const results = await providerSmoke([]);
    expect(results.map((r) => r.provider)).toEqual(providers);
    for (const result of results) {
      expect(result).toMatchObject({
        mode: 'fixture',
        requests: 0,
        inputTokens: 0,
        outputTokens: 0,
      });
    }
    expect(await providerSmoke(['--provider', 'anthropic'])).toHaveLength(1);
    expect(send).not.toHaveBeenCalled();
  });

  it.each(
    [
      ['--live'],
      ['--provider', 'other', '--live'],
      ['--provider', 'openai', '--provider', 'anthropic', '--live'],
      ['--provider', 'openai', '--live', '--model', 'expensive'],
      ['--live', '--provider', 'anthropic', 'my question'],
    ].map((args) => ({ args }))
  )('rejects ambiguous or unbounded options $args', async ({ args }) => {
    await expect(providerSmoke(args)).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it('requires the selected credential without falling back', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '  ');
    await expect(
      providerSmoke(['--live', '--provider', 'anthropic'])
    ).rejects.toThrow(/ANTHROPIC_API_KEY/);
    expect(send).not.toHaveBeenCalled();
  });

  it.each(providers)(
    'limits %s to one small fixed request and reports actual usage',
    async (provider) => {
      send.mockResolvedValueOnce(Response.json(replies[provider]));
      const results = await providerSmoke(['--provider', provider, '--live']);
      expect(send).toHaveBeenCalledTimes(1);
      const [url, init] = send.mock.calls[0];
      const claude = provider === 'anthropic';
      expect(url).toBe(
        claude
          ? 'https://api.anthropic.com/v1/messages'
          : 'https://api.openai.com/v1/chat/completions'
      );
      expect(init?.redirect).toBe('error');
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      const headers = new Headers(init?.headers);
      expect(headers.get('x-api-key')).toBe(claude ? 'test-anthropic' : null);
      expect(headers.get('authorization')).toBe(
        claude ? null : 'Bearer test-openai'
      );
      if (claude) expect(headers.get('anthropic-version')).toBe('2023-06-01');
      expect(JSON.parse(String(init?.body))).toEqual({
        model: claude ? 'claude-haiku-5-5' : 'gpt-6-luna',
        ...(claude
          ? { thinking: { type: 'disabled' } }
          : { reasoning_effort: 'none' }),
        messages: [{ role: 'user', content: 'Reply only OK' }],
        [claude ? 'max_tokens' : 'max_completion_tokens']: 8,
      });
      expect(results).toEqual([
        expect.objectContaining({
          provider,
          mode: 'live',
          requests: 1,
          inputTokens: claude ? 12 : 11,
          outputTokens: 1,
        }),
      ]);
      expect(JSON.stringify(results)).not.toContain('test-');
    }
  );

  it.each([401, 429, 500])(
    'fails once on HTTP %i without exposing the response',
    async (status) => {
      send.mockResolvedValueOnce(new Response('private data', { status }));
      await expect(
        providerSmoke(['--provider', 'anthropic', '--live'])
      ).rejects.toThrow(new RegExp('^anthropic: HTTP ' + status + '$'));
      expect(send).toHaveBeenCalledTimes(1);
    }
  );

  it('does not retry or expose network errors', async () => {
    send.mockRejectedValueOnce(new Error('test-anthropic'));
    await expect(
      providerSmoke(['--provider', 'anthropic', '--live'])
    ).rejects.toThrow(/^anthropic: request failed$/);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'openai',
      {
        ...replies.openai,
        choices: [{ ...replies.openai.choices[0], finish_reason: 'length' }],
      },
    ],
    ['openai', { ...replies.openai, usage: undefined }],
    [
      'openai',
      {
        ...replies.openai,
        choices: [
          {
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: 'OK',
              tool_calls: [{ id: 'unexpected' }],
            },
          },
        ],
      },
    ],
    ['openai', { ...replies.openai, choices: [] }],
    ['anthropic', { ...replies.anthropic, stop_reason: 'max_tokens' }],
    [
      'anthropic',
      {
        ...replies.anthropic,
        content: [
          { type: 'text', text: 'OK' },
          { type: 'tool_use', id: 'unexpected' },
        ],
      },
    ],
    [
      'anthropic',
      { ...replies.anthropic, content: [{ type: 'text', text: 'not OK' }] },
    ],
    [
      'anthropic',
      { ...replies.anthropic, usage: { input_tokens: 12, output_tokens: 12 } },
    ],
  ] as const)('rejects incomplete %s responses %#', async (provider, reply) => {
    send.mockResolvedValueOnce(Response.json(reply));
    await expect(
      providerSmoke(['--provider', provider, '--live'])
    ).rejects.toThrow(/invalid response/);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
