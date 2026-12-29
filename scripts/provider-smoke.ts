/** Connectivity only. Never submit a conversation, invoke a tool or retry. */
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { isEntryPoint } from './entry-point.mjs';
import fixtures from './fixtures/provider-smoke.json';

const providers = ['anthropic', 'openai'] as const;
type Provider = (typeof providers)[number];
const limit = 8;
const messages = [{ role: 'user', content: 'Reply only OK' }];
const output = z.int().positive().max(limit);
const ok = z.string().trim().pipe(z.literal('OK'));
const contracts = {
  anthropic: {
    url: 'https://api.anthropic.com/v1/messages',
    key: 'ANTHROPIC_API_KEY',
    headers: (key: string) => ({
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    }),
    request: {
      model: 'claude-haiku-5-5',
      thinking: { type: 'disabled' },
      messages,
      max_tokens: limit,
    },
    response: z
      .object({
        role: z.literal('assistant'),
        content: z.tuple([z.object({ type: z.literal('text'), text: ok })]),
        stop_reason: z.literal('end_turn'),
        usage: z.object({
          input_tokens: z.int().positive(),
          output_tokens: output,
        }),
      })
      .transform(({ usage }) => ({
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
      })),
  },
  openai: {
    url: 'https://api.openai.com/v1/chat/completions',
    key: 'OPENAI_API_KEY',
    headers: (key: string) => ({ authorization: 'Bearer ' + key }),
    request: {
      model: 'gpt-6-luna',
      reasoning_effort: 'none',
      messages,
      max_completion_tokens: limit,
    },
    response: z
      .object({
        choices: z.tuple([
          z.object({
            finish_reason: z.literal('stop'),
            message: z.object({
              role: z.literal('assistant'),
              content: ok,
              refusal: z.null().optional(),
              tool_calls: z.null().optional(),
              function_call: z.null().optional(),
            }),
          }),
        ]),
        usage: z.object({
          prompt_tokens: z.int().positive(),
          completion_tokens: output,
        }),
      })
      .transform(({ usage }) => ({
        inputTokens: usage.prompt_tokens,
        outputTokens: usage.completion_tokens,
      })),
  },
};

async function requestOnce(provider: Provider): Promise<unknown> {
  const contract = contracts[provider];
  const key = process.env[contract.key]?.trim();
  if (!key) throw new Error('Missing ' + contract.key);
  const response = await fetch(contract.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...contract.headers(key) },
    body: JSON.stringify(contract.request),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw new Error(provider + ': request failed');
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(provider + ': HTTP ' + response.status);
  }
  return response.json().catch(() => null);
}

export async function providerSmoke(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      provider: { type: 'string', multiple: true },
      live: { type: 'boolean', default: false },
    },
  });
  const selected = values.provider?.[0];
  if (
    values.provider &&
    (values.provider.length !== 1 ||
      (selected !== 'anthropic' && selected !== 'openai'))
  ) {
    throw new Error('Choose one --provider anthropic or --provider openai');
  }
  if (values.live && !selected)
    throw new Error('--live requires one --provider');

  const results = [];
  for (const provider of providers) {
    if (selected && provider !== selected) continue;
    const raw = values.live ? await requestOnce(provider) : fixtures[provider];
    const result = contracts[provider].response.safeParse(raw);
    if (!result.success)
      throw new Error(provider + ': invalid response or usage');
    results.push({
      provider,
      mode: values.live ? 'live' : 'fixture',
      model: contracts[provider].request.model,
      requests: values.live ? 1 : 0,
      ...(values.live ? result.data : { inputTokens: 0, outputTokens: 0 }),
    });
  }
  return results;
}

if (isEntryPoint(import.meta.url)) {
  providerSmoke(process.argv.slice(2))
    .then((results) => {
      for (const result of results) console.log(JSON.stringify(result));
    })
    .catch((error: unknown) => {
      console.error(
        error instanceof Error ? error.message : 'Smoke check failed'
      );
      process.exitCode = 1;
    });
}
