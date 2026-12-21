// Record/replay for the System One decision endpoint (`POST /v1/systemone`),
// mounted on the aimock server so e2e backends reach the decision model and
// the chat model through one mock. aimock has no decision endpoint of its own.
import type { Mountable } from 'aimock';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface DecisionFixture {
  readonly match: { readonly questionIds: readonly string[]; readonly state: unknown };
  readonly response: { readonly status: number; readonly requestId?: string; readonly body: unknown };
}

/** What a replay observer learns about one request: never its state or headers. */
export interface DecisionRequestInfo {
  readonly questionIds: readonly string[];
  readonly matched: boolean;
}

export type DecisionMountOptions =
  | {
      readonly mode: 'replay';
      readonly fixtures: readonly DecisionFixture[];
      /** Test-only: called once per well-formed request, after matching. */
      readonly onRequest?: (info: DecisionRequestInfo) => void;
    }
  | { readonly mode: 'record'; readonly upstream?: string; readonly recordFile: string };

const DEFAULT_UPSTREAM = 'https://api.typesafe.ai';
const REQUEST_ID_HEADER = 'x-typesafe-request-id';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Why `entry` is not a DecisionFixture, or null when it is. Never quotes `state`. */
function invalidReason(entry: unknown): string | null {
  if (!isObject(entry)) return 'is not an object';
  const { match, response } = entry;
  if (!isObject(match)) return '"match" is not an object';
  if (!Array.isArray(match['questionIds']) || !match['questionIds'].every((id) => typeof id === 'string')) {
    return '"match.questionIds" is not an array of strings';
  }
  if (!isObject(response)) return '"response" is not an object';
  if (typeof response['status'] !== 'number') return '"response.status" is not a number';
  if (response['requestId'] !== undefined && typeof response['requestId'] !== 'string') {
    return '"response.requestId" is not a string';
  }
  return null;
}

/** Read every `*.json` file directly in `dir` (name order), each `{ "decisions": DecisionFixture[] }`. */
export function loadDecisionFixtures(dir: string): DecisionFixture[] {
  const out: DecisionFixture[] = [];
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  for (const file of files) {
    const path = join(dir, file);
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(path, 'utf-8'));
    } catch {
      throw new Error(`[aimock-harness] decision fixture file ${path} is not valid JSON`);
    }
    const decisions = isObject(parsed) ? parsed['decisions'] : undefined;
    if (!Array.isArray(decisions)) {
      throw new Error(`[aimock-harness] decision fixture file ${path} has no "decisions" array`);
    }
    decisions.forEach((entry: unknown, index) => {
      const reason = invalidReason(entry);
      if (reason) throw new Error(`[aimock-harness] decision fixture file ${path}, entry ${index}: ${reason}`);
    });
    out.push(...(decisions as DecisionFixture[]));
  }
  return out;
}

/** Deep equality where object key order never matters and array order does. */
function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => jsonEqual(item, b[i]));
  }
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  return ak.every(
    (k) => Object.prototype.hasOwnProperty.call(b, k) && jsonEqual((a as never)[k], (b as never)[k]),
  );
}

function matchesFixture(match: DecisionFixture['match'], questionIds: readonly string[], state: unknown): boolean {
  const ids = [...match.questionIds].sort();
  return (
    ids.length === questionIds.length && ids.every((id, i) => id === questionIds[i]) && jsonEqual(match.state, state)
  );
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

function writeError(res: ServerResponse, status: number, type: string, message: string): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { message, type } }));
}

/** The match key of a request: its sorted question ids and its state. Null when the body is unusable. */
function parseRequest(raw: string): DecisionFixture['match'] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const { questions, state } = parsed as { questions?: unknown; state?: unknown };
  if (typeof questions !== 'object' || questions === null || Array.isArray(questions)) return null;
  return { questionIds: Object.keys(questions).sort(), state };
}

function replay(
  fixtures: readonly DecisionFixture[],
  key: DecisionFixture['match'],
  res: ServerResponse,
  onRequest?: (info: DecisionRequestInfo) => void,
): void {
  const hit = fixtures.find((f) => matchesFixture(f.match, key.questionIds, key.state));
  onRequest?.({ questionIds: [...key.questionIds], matched: hit !== undefined });
  if (!hit) {
    // Never echo `state`: it can hold conversation text.
    writeError(
      res,
      404,
      'decision_fixture_miss',
      `[aimock-harness] no decision fixture for questions [${key.questionIds.join(', ')}] with this state`,
    );
    return;
  }
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (hit.response.requestId !== undefined) headers[REQUEST_ID_HEADER] = hit.response.requestId;
  res.writeHead(hit.response.status, headers);
  res.end(JSON.stringify(hit.response.body));
}

/** Rewrite the record file whole, replacing an entry with an equal match or appending. */
function storeRecording(recordFile: string, entry: DecisionFixture): void {
  const existing: DecisionFixture[] = existsSync(recordFile)
    ? ((JSON.parse(readFileSync(recordFile, 'utf-8')) as { decisions?: DecisionFixture[] }).decisions ?? [])
    : [];
  const index = existing.findIndex((f) => matchesFixture(f.match, entry.match.questionIds, entry.match.state));
  if (index === -1) existing.push(entry);
  else existing[index] = entry;
  mkdirSync(dirname(recordFile), { recursive: true });
  writeFileSync(recordFile, `${JSON.stringify({ decisions: existing }, null, 2)}\n`);
}

async function record(
  upstream: string,
  recordFile: string,
  req: IncomingMessage,
  raw: string,
  key: DecisionFixture['match'],
  res: ServerResponse,
): Promise<void> {
  const target = `${upstream.replace(/\/+$/, '')}/v1/systemone`;
  // The Authorization value is forwarded and nothing else: it is never stored,
  // logged or placed in a response.
  const headers: Record<string, string> = {
    'content-type': req.headers['content-type'] ?? 'application/json',
  };
  if (req.headers.authorization !== undefined) headers['authorization'] = req.headers.authorization;

  let status: number;
  let text: string;
  let requestId: string | null;
  let contentType: string | null;
  try {
    const upstreamRes = await fetch(target, { method: 'POST', headers, body: raw });
    status = upstreamRes.status;
    requestId = upstreamRes.headers.get(REQUEST_ID_HEADER);
    contentType = upstreamRes.headers.get('content-type');
    text = await upstreamRes.text();
  } catch {
    writeError(res, 502, 'decision_upstream_error', `[aimock-harness] decision upstream ${target} could not be reached`);
    return;
  }

  if (status >= 200 && status < 300) {
    let body: unknown;
    let parsed = true;
    try {
      body = JSON.parse(text);
    } catch {
      parsed = false;
    }
    if (parsed) {
      try {
        storeRecording(recordFile, {
          match: key,
          response: requestId !== null ? { status, requestId, body } : { status, body },
        });
      } catch {
        writeError(
          res,
          500,
          'decision_record_error',
          `[aimock-harness] could not read or write the decision record file ${recordFile}`,
        );
        return;
      }
    }
  }

  const outHeaders: Record<string, string> = { 'content-type': contentType ?? 'application/json' };
  if (requestId !== null) outHeaders[REQUEST_ID_HEADER] = requestId;
  res.writeHead(status, outHeaders);
  res.end(text);
}

/**
 * A handler for aimock's `mount('/v1/systemone', ...)`. Replay answers from
 * fixtures (404 on a miss); record forwards to the real endpoint and stores
 * each 2xx JSON answer by its match key.
 */
export function createDecisionMount(options: DecisionMountOptions): Mountable {
  return {
    async handleRequest(req, res, pathname) {
      if (pathname !== '/') return false;
      if (req.method !== 'POST') {
        res.setHeader('allow', 'POST');
        writeError(res, 405, 'decision_method_not_allowed', '[aimock-harness] the decision endpoint accepts POST only');
        return true;
      }
      const raw = await readBody(req);
      const key = parseRequest(raw);
      if (!key) {
        writeError(
          res,
          400,
          'decision_fixture_bad_request',
          '[aimock-harness] decision request must be a JSON object with a "questions" object',
        );
        return true;
      }
      if (options.mode === 'replay') replay(options.fixtures, key, res, options.onRequest);
      else await record(options.upstream ?? DEFAULT_UPSTREAM, options.recordFile, req, raw, key, res);
      return true;
    },
  };
}
