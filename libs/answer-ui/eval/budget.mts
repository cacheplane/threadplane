import { createHash } from 'node:crypto';
import { existsSync, linkSync, unlinkSync, writeFileSync } from 'node:fs';
import { Journal, validateStage, type Result, type Usage } from './journal.mts';

export const budgetFlags = {
  'dry-run': { type: 'boolean' },
  'max-calls': { type: 'string', multiple: true },
  live: { type: 'boolean' },
  stage: { type: 'string' },
  recordings: { type: 'string' },
  budget: { type: 'string' },
  sample: { type: 'string' },
  'approve-release': { type: 'boolean' },
  'capture-instructions': { type: 'boolean' },
  'retry-errors': { type: 'boolean' },
  'retry-interrupted': { type: 'boolean' },
} as const;

type Flags = {
  [K in keyof typeof budgetFlags]?: (typeof budgetFlags)[K] extends { multiple: true } ? string[] :
    (typeof budgetFlags)[K]['type'] extends 'boolean' ? boolean : string
};

export function checkBudget(
  values: Flags, calls: number, description: string, ids: string[], out: string
) {
  console.log(`${description}, at most ${calls} model calls, SDK retries disabled.`);
  const limits = values['max-calls'];
  if (limits) {
    const [limit] = limits;
    if (limits.length !== 1 || !/^[1-9]\d*$/.test(limit) || !Number.isSafeInteger(Number(limit)))
      throw Error('Supply --max-calls once with a positive integer.');
    if (calls > Number(limit)) throw Error(`Up to ${calls} model calls would exceed --max-calls ${limit}.`);
  }
  if (values['dry-run']) {
    console.log('Dry run. No requests sent or output written.');
    return;
  }
  if (existsSync(out)) throw Error('Choose a new output path.');
  if (values.stage !== 'local' && !limits) throw Error('Paid collection requires --max-calls N.');
  if (values.stage !== 'local' && !values.live) throw Error('Paid collection requires --live. Use --stage local to replay.');
  const options = {
    stage: values.stage, live: values.live, budget: values.budget, recordings: values.recordings ?? '',
    approveRelease: values['approve-release'], captureInstructions: values['capture-instructions'],
    retryErrors: values['retry-errors'], retryInterrupted: values['retry-interrupted'], sample: values.sample,
  };
  validateStage(options, ids);
  if (values.live && !process.env['OPENAI_API_KEY']) throw Error('Paid collection requires OPENAI_API_KEY.');
  return new Journal(options);
}

export interface Evidence {
  usage?: Usage;
  requestKeys?: string[];
  instructions?: string;
}

export type Recorded<T> = { value?: T; error?: string; ms: number; usage: Usage; requestKeys: string[] };
const pending = new WeakMap<Journal, Map<string, Promise<Recorded<unknown>>>>();

export async function recorded<T>(
  journal: Journal, request: unknown, send: () => Promise<Result & { value: T }>
): Promise<Recorded<T>> {
  const endpoint = createHash('sha256').update(process.env['OPENAI_BASE_URL'] ?? 'openai').digest('hex');
  const body = { endpoint, request };
  const key = journal.requestKey(body);
  let inflight = pending.get(journal);
  if (!inflight) pending.set(journal, inflight = new Map());
  const existing = inflight.get(key);
  if (existing) return existing as Promise<Recorded<T>>;
  const work = attempt(journal, body, send).finally(() => inflight.delete(key));
  inflight.set(key, work);
  return work;
}

const quotaCodes = new Set(['insufficient_quota', 'billing_hard_limit_reached', 'usage_limit_reached', 'credit_balance_too_low']);

// Transient rate limits can also return 429. Only explicit billing signals
// close a journal. Stream failures and SDK exceptions share this boundary.
function quotaDenied(error: unknown): boolean {
  const fields = (value: unknown) => value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const outer = fields(error);
  const body = fields(outer.body);
  return outer.status === 402 || outer.status_code === 402 ||
    [outer, fields(outer.error), body, fields(body.error)].some(
      item => [item.code, item.type].some(code => typeof code === 'string' && quotaCodes.has(code))
    );
}

export function checkQuota(error: unknown): void {
  if (quotaDenied(error)) throw Object.assign(new Error('Provider quota exhausted'), { name: 'ProviderQuotaExceeded' });
}

async function attempt<T>(journal: Journal, request: unknown, send: () => Promise<Result & { value: T }>) {
  const entry = journal.begin(request);
  let result = entry.result;
  let usage = entry.usage;
  if (entry.id !== undefined) {
    const start = performance.now();
    try { result = await send(); }
    catch (error) {
      const name = quotaDenied(error) ? 'ProviderQuotaExceeded' : error instanceof Error ? error.name : 'failed';
      result = { error: name, ms: Math.round(performance.now() - start) };
    }
    usage = journal.finish(entry.id, result);
  }
  if (!result || !usage) throw Error('Missing request result or usage.');
  return { value: result.value as T | undefined, ms: result.ms, error: result.error, usage, requestKeys: [entry.key] };
}

/** Publish only complete exports. A killed collector can always resume from its journal. */
export function publish(journal: Journal, out: string, answers: unknown) {
  const tmp = out + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify(answers, null, 1), { flag: 'wx', mode: 0o600 });
  try { linkSync(tmp, out); } finally { unlinkSync(tmp); }
  console.log('Shared ledger including failed and interrupted attempts', journal.totals());
  journal.close();
}
