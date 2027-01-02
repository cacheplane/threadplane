/**
 * Both collectors use this journal. The Python bridge calls the same operations
 * over stdin. Only hashes, normalized results and accounting data reach SQLite.
 * No prompt, credential, raw HTTP response or image belongs in the ledger.
 */
import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { isHeld } from './matrix.mts';

export interface Limits {
  maxCalls: number;
  maxTokens: number;
  maxCostMicros: number;
  maxOutputTokens: number;
  inputMicrosPerMillion: number;
  outputMicrosPerMillion: number;
  // Allow for protocol framing, tools and image processing above the UTF-8 byte count.
  extraInputTokens: number;
}
export interface Usage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  estimated: boolean;
}
export interface Options {
  recordings: string;
  budget?: string;
  live?: boolean;
  stage?: string;
  approveRelease?: boolean;
  captureInstructions?: boolean;
  retryErrors?: boolean;
  retryInterrupted?: boolean;
  sample?: string;
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
}
const integer = (n: number) => Number.isSafeInteger(n) && n > 0;

export function validateStage(options: Options, ids: string[]) {
  const { live, stage, approveRelease, captureInstructions } = options;
  const held = ids.some(isHeld);
  if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)))
    throw Error('Expected distinct conversation IDs.');
  if (captureInstructions && held) throw Error('Instruction capture is limited to open questions.');
  if (!live) {
    if (stage !== 'local') throw Error('Offline replay requires --stage local.');
    return;
  }
  if (stage === 'release') {
    if (!approveRelease) throw Error('Release collection requires --approve-release.');
  } else {
    if (stage !== 'dev' && stage !== 'candidate') throw Error('Paid collection requires --stage dev, candidate or release.');
    const limit = stage === 'dev' ? 12 : 48;
    if (held || ids.length > limit) throw Error(`Stage ${stage} allows at most ${limit} open conversations.`);
  }
}

function charge(limits: Limits, input: number, output: number) {
  const total = BigInt(input) * BigInt(limits.inputMicrosPerMillion) +
    BigInt(output) * BigInt(limits.outputMicrosPerMillion);
  return Number((total + 999999n) / 1000000n);
}

export interface Result {
  value?: unknown;
  error?: string;
  ms: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}
interface Entry {
  id: number;
  key: string;
  pid: number;
  input: number;
  output: number;
  cost: number;
  result: string | null;
  estimated: number;
}

export class Journal {
  private db: DatabaseSync;
  private options: Options;
  readonly limits: Limits;

  constructor(options: Options) {
    this.options = options;
    if (!options.recordings || options.recordings === ':memory:') throw Error('Supply a persistent --recordings PATH.');
    if (options.live) {
      if (!options.budget) throw Error('Paid collection requires --budget PATH.');
      const limits: Limits = JSON.parse(readFileSync(options.budget, 'utf8'));
      const fields: (keyof Limits)[] = ['maxCalls', 'maxTokens', 'maxCostMicros', 'maxOutputTokens',
        'inputMicrosPerMillion', 'outputMicrosPerMillion', 'extraInputTokens'];
      if (!limits || fields.some(k => !integer(limits[k]))) throw Error('Budget limits and rates must be positive integers.');
      closeSync(openSync(options.recordings, 'a', 0o600));
      this.db = new DatabaseSync(options.recordings);
      this.db.exec(`PRAGMA busy_timeout=5000;
        CREATE TABLE IF NOT EXISTS budget(id INTEGER PRIMARY KEY CHECK(id=1), limits TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS attempts(
          id INTEGER PRIMARY KEY, key TEXT NOT NULL, pid INTEGER NOT NULL,
          input INTEGER NOT NULL, output INTEGER NOT NULL, cost INTEGER NOT NULL,
          estimated INTEGER NOT NULL DEFAULT 1, result TEXT
        );
        CREATE INDEX IF NOT EXISTS by_key ON attempts(key);
        CREATE INDEX IF NOT EXISTS quota_stops ON attempts(id)
          WHERE json_extract(result, '$.error')='ProviderQuotaExceeded';`);
      this.db.prepare('INSERT OR IGNORE INTO budget VALUES(1, ?)').run(canonical(limits));
      this.limits = this.readLimits();
      if (canonical(limits) !== canonical(this.limits)) {
        this.close();
        throw Error('Budget differs from the shared recording ledger.');
      }
    } else {
      this.db = new DatabaseSync(options.recordings, { readOnly: true });
      this.limits = this.readLimits();
    }
  }

  private readLimits() {
    const row = this.db.prepare('SELECT limits FROM budget WHERE id=1').get();
    if (!row) throw Error('Missing recording budget.');
    return JSON.parse(String(row.limits)) as Limits;
  }

  totals(): Usage {
    const row = this.db.prepare(`SELECT count(*) calls, coalesce(sum(input), 0) inputTokens,
      coalesce(sum(output), 0) outputTokens, coalesce(sum(cost), 0) costMicros,
      coalesce(max(estimated), 0) estimated FROM attempts`).get();
    return { ...row, estimated: !!row?.['estimated'] } as Usage;
  }

  requestKey(request: unknown) {
    return createHash('sha256').update(canonical([1, this.options.sample ?? '1', request])).digest('hex');
  }

  /** Only a cache miss may reserve. A killed worker leaves the full debit intact. */
  begin(request: unknown, pid = process.pid) {
    const key = this.requestKey(request);
    const { live, retryErrors, retryInterrupted } = this.options;
    let committed = false;
    if (live) this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare('SELECT * FROM attempts WHERE key=? ORDER BY id DESC LIMIT 1').get(key) as unknown as Entry;
      if (row?.result) {
        const result = JSON.parse(row.result) as Result;
        if (!live || !retryErrors || !result.error)
          return { key, result, usage: this.usage(row) };
      } else if (row) {
        if (!live || !retryInterrupted || running(row.pid))
          throw Error('Request pending. Check the previous collector before retrying with --retry-interrupted.');
      }
      if (!live) throw Error('Offline replay has no matching recording.');
      // The denial and the stop are the same write. Check under the reservation
      // lock so a retry, another sample or a separate worker cannot bypass it.
      if (this.db.prepare("SELECT 1 FROM attempts WHERE json_extract(result, '$.error')='ProviderQuotaExceeded' LIMIT 1").get())
        throw Error('Provider quota exhausted. Paid collection stopped for this journal.');
      const limits = this.limits;
      const input = Buffer.byteLength(canonical(request)) + limits.extraInputTokens;
      const output = limits.maxOutputTokens;
      const cost = charge(limits, input, output);
      const spent = this.totals();
      if (spent.calls >= limits.maxCalls) throw Error('Shared call limit exhausted.');
      if (input + output > limits.maxTokens - spent.inputTokens - spent.outputTokens)
        throw Error('Shared token limit exhausted.');
      if (cost > limits.maxCostMicros - spent.costMicros) throw Error('Shared cost limit exhausted.');
      const { lastInsertRowid } = this.db.prepare(
        'INSERT INTO attempts(key,pid,input,output,cost) VALUES(?,?,?,?,?)'
      ).run(key, pid, input, output, cost);
      this.db.exec('COMMIT');
      committed = true;
      return { key, id: Number(lastInsertRowid) };
    } finally {
      // Node 22 runners may lack DatabaseSync.isTransaction. Every early
      // return, including a cache hit, must release our write lock.
      if (live && !committed) this.db.exec('ROLLBACK');
    }
  }

  finish(id: number, result: Result) {
    const row = this.db.prepare('SELECT * FROM attempts WHERE id=? AND result IS NULL').get(id) as unknown as Entry;
    if (!row) throw Error('Unknown or finished attempt.');
    const { inputTokens, outputTokens, totalTokens } = result;
    // Some adapters normalize absent usage fields to zero. A missing or
    // contradictory count cannot justify releasing any of the reservation.
    if (inputTokens !== undefined && outputTokens !== undefined &&
        integer(inputTokens) && integer(outputTokens) &&
        (totalTokens === undefined || totalTokens === inputTokens + outputTokens)) {
      row.estimated = 0;
      row.input = inputTokens;
      row.output = outputTokens;
      row.cost = charge(this.limits, row.input, row.output);
    }
    const update = this.db.prepare(`UPDATE attempts SET input=?,output=?,cost=?,estimated=?,result=?
      WHERE id=? AND result IS NULL`).run(row.input, row.output, row.cost, row.estimated, JSON.stringify(result), id);
    if (!update.changes) throw Error('Attempt already finished.');
    return this.usage(row);
  }

  private usage(row: Entry): Usage {
    return { calls: 1, inputTokens: row.input, outputTokens: row.output, costMicros: row.cost, estimated: !!row.estimated };
  }

  close() { this.db.close(); }
}

function running(pid: number) {
  try { process.kill(pid, 0); return true; }
  catch (e) { return (e as NodeJS.ErrnoException).code !== 'ESRCH'; }
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  let journal: Journal | undefined;
  for await (const line of createInterface({ input: process.stdin })) {
    try {
      const { action, options, ids, request, id, result } = JSON.parse(line);
      if (action === 'open') {
        validateStage(options, ids);
        journal = new Journal(options);
      }
      if (!journal) throw Error('Open the journal first.');
      const data = action === 'open' ? journal.limits
        : action === 'begin' ? journal.begin(request, process.ppid)
        : action === 'finish' ? journal.finish(id, result) : journal.totals();
      console.log(JSON.stringify({ data }));
    } catch (e) {
      console.log(JSON.stringify({ error: e instanceof Error ? e.message : 'Invalid recording request' }));
    }
  }
  journal?.close();
}
