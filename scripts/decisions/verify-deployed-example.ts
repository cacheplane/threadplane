#!/usr/bin/env npx tsx
/**
 * Checks the deployed `decisions` cockpit example. CI runs it in Production smoke.
 *
 * It creates a thread on the shared LangSmith deployment, runs the `decisions`
 * assistant with the example's four client view tools, waits for the run, and
 * reads the thread state. It exits 0 only when `values.decisions` holds exactly
 * one `choose-components` record that was acted on or abstained from by a
 * `jev-` model. That proves the decision key and `langchain-typesafe` are in
 * the deployed image.
 *
 * Usage:
 *   LANGSMITH_API_KEY=... npx tsx scripts/decisions/verify-deployed-example.ts
 *   LANGSMITH_API_KEY=... npx tsx scripts/decisions/verify-deployed-example.ts --url <deployment url>
 *
 * The script prints no key and no request header.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { judge, runError, truncate } from './judge.mjs';

export { judge };

const DECISION_NAME = 'choose-components';
const RUN_TIMEOUT_MS = 180000;

const here = dirname(fileURLToPath(import.meta.url));
const DEPLOYMENT_URLS_PATH = resolve(here, '../../deployment-urls.json');
const CLIENT_TOOLS_PATH = resolve(
  here,
  '../../cockpit/langgraph/decisions/python/tests/client_tools.json',
);

function parseUrlArg(argv: string[]): string | undefined {
  const index = argv.indexOf('--url');
  if (index === -1) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error('--url needs a value');
  return value;
}

function defaultUrl(): string {
  const urls = JSON.parse(readFileSync(DEPLOYMENT_URLS_PATH, 'utf-8')) as Record<string, string>;
  const url = (urls['streaming'] ?? '').trim();
  if (!url) throw new Error('deployment-urls.json has no `streaming` URL; pass --url');
  return url;
}

function authHeaders(): Record<string, string> {
  const apiKey = process.env['LANGSMITH_API_KEY'] ?? '';
  return apiKey ? { 'x-api-key': apiKey } : {};
}

async function requestJson(url: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${init.method ?? 'GET'} ${new URL(url).pathname} -> ${res.status} ${res.statusText}${text ? ` - ${truncate(text)}` : ''}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Expected JSON from ${new URL(url).pathname}, received: ${truncate(text)}`);
  }
}

/** Deletes the check's thread. A failed delete is reported and never changes the result. */
async function deleteThread(baseUrl: string, threadId: string, headers: Record<string, string>): Promise<void> {
  try {
    const res = await fetch(`${baseUrl}/threads/${threadId}`, {
      method: 'DELETE',
      headers,
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) console.warn(`⚠️  could not delete thread ${threadId}: ${res.status} ${res.statusText}`);
  } catch (error) {
    console.warn(`⚠️  could not delete thread ${threadId}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Runs the check and returns the exit code. */
async function main(): Promise<number> {
  const baseUrl = (parseUrlArg(process.argv.slice(2)) ?? defaultUrl()).replace(/\/+$/, '');
  const clientTools = JSON.parse(readFileSync(CLIENT_TOOLS_PATH, 'utf-8')) as unknown;
  const json = { 'Content-Type': 'application/json', ...authHeaders() };

  const thread = (await requestJson(
    `${baseUrl}/threads`,
    { method: 'POST', headers: json, body: JSON.stringify({ metadata: {} }) },
    30000,
  )) as { thread_id?: string };
  if (!thread.thread_id) throw new Error('thread creation response had no thread_id');
  const threadId = thread.thread_id;

  try {
    return await check(baseUrl, threadId, json, clientTools);
  } finally {
    await deleteThread(baseUrl, threadId, authHeaders());
  }
}

async function check(
  baseUrl: string,
  threadId: string,
  json: Record<string, string>,
  clientTools: unknown,
): Promise<number> {
  // `runs/wait` blocks until the run ends. A run that errors may return an
  // error status, which requestJson turns into a thrown message, or 200 with
  // the error under `__error__` in the body.
  const run = await requestJson(
    `${baseUrl}/threads/${threadId}/runs/wait`,
    {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        assistant_id: 'decisions',
        input: {
          messages: [{ role: 'user', content: 'What is the weather at SFO right now?' }],
          client_tools: clientTools,
        },
      }),
    },
    RUN_TIMEOUT_MS,
  );
  const error = runError(run);
  if (error !== undefined) {
    console.error(`❌ decisions example: the run failed — ${error}`);
    return 1;
  }

  const state = (await requestJson(
    `${baseUrl}/threads/${threadId}/state`,
    { headers: json },
    30000,
  )) as { values?: unknown };

  const result = judge(state.values);
  if (result.ok === false) {
    console.error(`❌ decisions example: ${result.message}`);
    return 1;
  }
  console.log(`✅ decisions example recorded one ${DECISION_NAME} decision (${baseUrl})`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => process.exit(code), (error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ decisions example verification failed — ${message}`);
    process.exit(1);
  });
}
