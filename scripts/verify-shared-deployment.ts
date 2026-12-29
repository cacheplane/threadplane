#!/usr/bin/env npx tsx
/**
 * Verify the shared cockpit LangSmith deployment.
 *
 * Usage:
 *   npx tsx scripts/verify-shared-deployment.ts --dry-run
 *   npx tsx scripts/verify-shared-deployment.ts
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { z } from 'zod';
import { isEntryPoint } from './entry-point.mjs';

type DeploymentUrls = Record<string, string>;

const REQUIRED_URL_KEYS = [
  'streaming',
  'deployment-runtime',
  'planning',
  'filesystem',
] as const;

// The deep-agent graphs are composed by middleware, so only their entry
// connection is stable. Check named paths on graphs we build ourselves.
const graphPaths = new Map<string, string[]>([
  ['streaming', ['generate']],
  ['deployment-runtime', ['generate']],
  ['da-planning', []],
  ['da-filesystem', []],
  ['c-generative-ui', ['prepare_turn']],
  ['c-a2ui', ['route']],
  ['chat', ['generate']],
  ['decisions', ['choose_components', 'generate']],
]);
const graphIds = [...graphPaths.keys()];
const graphSchema = z.object({
  nodes: z.array(z.object({ id: z.string().min(1) })),
  edges: z.array(z.object({ source: z.string(), target: z.string() })),
});

const DEPLOYMENT_URLS_PATH = resolve(__dirname, '../deployment-urls.json');

function parseArgs(argv: string[]) {
  return {
    dryRun: argv.includes('--dry-run'),
  };
}

function readDeploymentUrls(): DeploymentUrls {
  const raw = readFileSync(DEPLOYMENT_URLS_PATH, 'utf-8');
  return JSON.parse(raw) as DeploymentUrls;
}

function normalizeUrl(value: string | undefined): string {
  return (value ?? '').trim();
}

function isPlaceholderUrl(url: string): boolean {
  return url === 'PENDING_DEPLOYMENT' || url.includes('placeholder');
}

export function getSharedUrl(
  urls: DeploymentUrls = readDeploymentUrls()
): string {
  const entries = Object.entries(urls);
  if (entries.length === 0) {
    throw new Error(
      'deployment-urls.json does not contain any deployment entries'
    );
  }

  const normalized = entries.map(
    ([name, url]) => [name, normalizeUrl(url)] as const
  );
  const missing = normalized.filter(([, url]) => url.length === 0);
  if (missing.length > 0) {
    throw new Error(
      `Missing deployment URL for: ${missing.map(([name]) => name).join(', ')}`
    );
  }

  const unique = [...new Set(normalized.map(([, url]) => url))];
  if (unique.length !== 1) {
    throw new Error(
      [
        'deployment-urls.json must resolve every active capability to the same shared URL',
        `Found URLs: ${unique.join(', ')}`,
      ].join('\n')
    );
  }

  return unique[0]!;
}

function validateRequiredAssistants(urls: DeploymentUrls) {
  const missing = REQUIRED_URL_KEYS.filter((id) => !normalizeUrl(urls[id]));
  if (missing.length > 0) {
    throw new Error(
      `Missing required deployment URL keys: ${missing.join(', ')}`
    );
  }
}

async function readJson(url: string, timeoutMs: number): Promise<unknown> {
  const apiKey = process.env['LANGSMITH_API_KEY'];
  const response = await fetch(url, {
    headers: apiKey ? { 'x-api-key': apiKey } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((error: unknown) => {
    if (error instanceof DOMException && error.name === 'TimeoutError')
      throw error;
    throw new Error('request failed');
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`HTTP ${response.status}`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error('Expected JSON');
  }
}

export async function verifyHealth(url: string) {
  // A cold start on the shared deployment can take 32 seconds.
  const data = await readJson(`${url}/ok`, 60_000);
  if (!z.object({ ok: z.literal(true) }).safeParse(data).success) {
    throw new Error('/ok returned an unhealthy response');
  }
}

function verifyPath(id: string, body: unknown) {
  const graph = graphSchema.safeParse(body);
  if (!graph.success) throw new Error('Invalid graph');
  const { nodes, edges } = graph.data;
  const ids = new Set(nodes.map((node) => node.id));
  const path = graphPaths.get(id) ?? [];
  let source = '__start__';
  if (!ids.has(source)) throw new Error('Missing start node');
  if (
    !path.length &&
    !edges.some(
      (edge) =>
        edge.source === source &&
        edge.target !== '__end__' &&
        edge.target !== source &&
        ids.has(edge.target)
    )
  ) {
    throw new Error('Missing entry edge');
  }
  for (const target of path) {
    if (
      !ids.has(target) ||
      !edges.some((edge) => edge.source === source && edge.target === target)
    ) {
      throw new Error(`Missing edge ${source} -> ${target}`);
    }
    source = target;
  }
}

export async function verifyGraphs(
  url: string,
  ids: readonly string[] = graphIds
) {
  for (const id of ids) {
    try {
      const body = await readJson(
        `${url}/assistants/${encodeURIComponent(id)}/graph`,
        15_000
      );
      verifyPath(id, body);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Graph check failed';
      throw new Error(`${id}: ${message}`);
    }
  }
}

async function main() {
  const { dryRun } = parseArgs(process.argv.slice(2));
  const urls = readDeploymentUrls();
  validateRequiredAssistants(urls);

  const sharedUrl = getSharedUrl(urls);
  const activeNames = Object.keys(urls).sort();

  if (dryRun) {
    console.log(
      `✅ deployment-urls.json is shared across ${activeNames.length} active capabilities`
    );
    console.log(
      `✅ required deployment URL keys present: ${REQUIRED_URL_KEYS.join(', ')}`
    );
    console.log(`✅ graph checks configured: ${graphIds.join(', ')}`);
    console.log(`✅ shared URL: ${sharedUrl}`);
    if (isPlaceholderUrl(sharedUrl)) {
      console.log('ℹ️  shared URL is still a placeholder');
    }
    return;
  }

  if (isPlaceholderUrl(sharedUrl)) {
    throw new Error(
      'deployment-urls.json still points at PENDING_DEPLOYMENT; live verification requires a real URL'
    );
  }

  await verifyHealth(sharedUrl);
  console.log(`✅ shared deployment healthy (${sharedUrl})`);

  await verifyGraphs(sharedUrl);
  console.log(`✅ verified graph connections: ${graphIds.join(', ')}`);
}

if (isEntryPoint(import.meta.url)) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ shared deployment verification failed — ${message}`);
    process.exit(1);
  });
}
