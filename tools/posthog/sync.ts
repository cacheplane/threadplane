import { readFile, readdir } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { DashboardLocal, InsightLocal, CohortLocal } from './schema.js';
import { percentageFilter, trafficProperties } from './traffic.js';
import { z } from 'zod';

// Minimal remote shapes — we only read fields we use, so we keep these loose.
export interface RemoteDashboard { id: number; name: string; tags?: string[] }
export interface RemoteInsight { id: number; name: string; filters?: unknown; dashboards?: number[] }
export interface RemoteCohort { id: number; name: string }

// Transport interface. The real client adapts openapi-fetch to this shape.
export interface SyncClient {
  listDashboards(): Promise<RemoteDashboard[]>;
  listInsights(): Promise<RemoteInsight[]>;
  listCohorts(): Promise<RemoteCohort[]>;
  createDashboard(body: any): Promise<RemoteDashboard>;
  createInsight(body: any): Promise<RemoteInsight>;
  createCohort(body: any): Promise<RemoteCohort>;
  updateDashboard(id: number, body: any): Promise<RemoteDashboard>;
  updateInsight(id: number, body: any): Promise<RemoteInsight>;
  updateCohort(id: number, body: any): Promise<RemoteCohort>;
  deleteDashboard(id: number): Promise<void>;
  deleteInsight(id: number): Promise<void>;
  deleteCohort(id: number): Promise<void>;
}

export type Kind = 'dashboard' | 'insight' | 'cohort';

export interface PlanItem {
  kind: Kind;
  local?: any;
  remote?: any;
  remoteId?: number;
  path?: string;
}

export interface SyncPlan {
  create: PlanItem[];
  update: PlanItem[];
  orphan: PlanItem[];
}

async function loadLocalDir<T>(
  root: string,
  subdir: string,
  schema: z.ZodType<T>,
): Promise<Array<{ data: T; path: string }>> {
  const dir = join(root, subdir);
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  const out: Array<{ data: T; path: string }> = [];
  for (const f of files) {
    const path = join(subdir, f);
    const json = JSON.parse(await readFile(join(root, path), 'utf8'));
    const result = schema.safeParse(json);
    if (!result.success) {
      throw new Error(`${path}: ${JSON.stringify(result.error.issues)}`);
    }
    out.push({ data: result.data, path });
  }
  return out;
}

function matchRemoteById<R extends { id: number; name: string }>(
  local: { posthog_id: number | null; name: string },
  remotes: R[],
): { remote: R | null; ambiguous: R[] } {
  if (local.posthog_id !== null) {
    const remote = remotes.find((r) => r.id === local.posthog_id) ?? null;
    return { remote, ambiguous: [] };
  }
  const named = remotes.filter((r) => r.name === local.name);
  if (named.length === 1) return { remote: named[0], ambiguous: [] };
  if (named.length > 1) return { remote: null, ambiguous: named };
  return { remote: null, ambiguous: [] };
}

export async function computePlan({
  root,
  client,
}: {
  root: string;
  client: SyncClient;
}): Promise<SyncPlan> {
  const localDashboards = await loadLocalDir(root, 'dashboards', DashboardLocal);
  const localInsights = await loadLocalDir(root, 'insights', InsightLocal);
  const localCohorts = await loadLocalDir(root, 'cohorts', CohortLocal);
  const remoteDashboards = await client.listDashboards();
  const remoteInsights = await client.listInsights();
  const remoteCohorts = await client.listCohorts();

  const plan: SyncPlan = { create: [], update: [], orphan: [] };
  const matchedRemoteIds = { dashboard: new Set<number>(), insight: new Set<number>(), cohort: new Set<number>() };

  const apply = <L extends { slug: string; posthog_id: number | null; name: string }, R extends { id: number; name: string }>(
    kind: Kind,
    locals: Array<{ data: L; path: string }>,
    remotes: R[],
    matched: Set<number>,
  ) => {
    for (const { data, path } of locals) {
      const { remote, ambiguous } = matchRemoteById(data, remotes);
      if (remote) {
        plan.update.push({ kind, local: data, remote, remoteId: remote.id, path });
        matched.add(remote.id);
      } else if (ambiguous.length > 0) {
        plan.create.push({ kind, local: data, path });
        for (const r of ambiguous) {
          plan.orphan.push({ kind, remote: r });
          matched.add(r.id);
        }
      } else {
        plan.create.push({ kind, local: data, path });
      }
    }
    for (const r of remotes) {
      if (!matched.has(r.id)) {
        plan.orphan.push({ kind, remote: r });
      }
    }
  };

  apply('dashboard', localDashboards, remoteDashboards, matchedRemoteIds.dashboard);
  apply('insight', localInsights, remoteInsights, matchedRemoteIds.insight);
  apply('cohort', localCohorts, remoteCohorts, matchedRemoteIds.cohort);

  return plan;
}

import { writeFile, rename } from 'node:fs/promises';

export interface ApplyResult {
  applied: number;
  failed: number;
  errors: Array<{ kind: Kind; slug: string; error: string }>;
}

export interface ApplyOptions {
  root: string;
  client: SyncClient;
  plan: SyncPlan;
  dryRun?: boolean;
  deleteOrphans?: boolean;
}

async function atomicWriteJson(path: string, data: unknown): Promise<void> {
  const tmpPath = `${path}.tmp`;
  await writeFile(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await rename(tmpPath, path);
}

function resolveTiles(
  dashboard: any,
  insightSlugToId: Map<string, number>,
): Array<{ insight: number }> {
  return (dashboard.tiles ?? []).map((t: { insight: string }) => {
    const id = insightSlugToId.get(t.insight);
    if (id === undefined) {
      throw new Error(
        `dashboards/${dashboard.slug}.json references unknown insight slug "${t.insight}"`,
      );
    }
    return { insight: id };
  });
}

// Map our local InsightLocal shape (flat fields per zod schema) to PostHog's
// modern query schema (HogQL-style InsightVizNode). The legacy `filters` shape
// is rejected by modern PostHog projects.
//
// Schema reference: https://posthog.com/docs/api/queries
//
// Exported for unit testing.
export function toPostHogInsight(local: any): any {
  const base = {
    name: local.name,
    description: local.description ?? '',
  };
  const kind: string = local.kind;

  if (kind === 'funnel') {
    return {
      ...base,
      query: {
        kind: 'InsightVizNode',
        source: {
          kind: 'FunnelsQuery',
          series: (local.steps ?? []).map((s: any) => ({
            kind: 'EventsNode',
            event: s.event,
            name: s.name ?? s.event,
            math: 'total',
          })),
          dateRange: { date_from: local.date_from ?? '-30d' },
          funnelsFilter: {
            funnelWindowInterval: local.window_minutes ?? 60,
            funnelWindowIntervalUnit: 'minute',
          },
        },
      },
    };
  }

  if (kind === 'trends') {
    const source: any = {
      kind: 'TrendsQuery',
      series: (local.events ?? []).map((e: any) => ({
        kind: 'EventsNode',
        event: e.event,
        name: e.name ?? e.event,
        ...(e.name ? { custom_name: e.name } : {}),
        math: e.math ?? 'total',
        ...(e.math === 'p75' ? { math_property: e.math_property } : {}),
        properties: [
          ...(e.properties ?? []).map((p: any) => ({
            key: p.key,
            ...(p.value !== undefined ? { value: p.value } : {}),
            operator: p.operator ?? 'exact',
            type: 'event',
          })),
          ...trafficProperties(e.event, e.traffic),
        ],
      })),
      dateRange: { date_from: local.date_from ?? '-30d' },
      interval: local.interval ?? 'day',
      trendsFilter: local.automation_percentage ? percentageFilter : {},
    };
    if (local.breakdown) {
      source.breakdownFilter = {
        breakdown_type: 'event',
        breakdown: local.breakdown,
        breakdown_limit: local.breakdown_limit,
      };
    }
    return {
      ...base,
      query: { kind: 'InsightVizNode', source },
    };
  }

  // retention or other — minimal passthrough; not used in Spec 1A.
  return {
    ...base,
    query: {
      kind: 'InsightVizNode',
      source: {
        kind: 'RetentionQuery',
        dateRange: { date_from: local.date_from ?? '-30d' },
      },
    },
  };
}

// Map DashboardLocal to PostHog's body shape. tiles is read-only on create/update;
// stripped here. The wiring pass associates insights with dashboards instead.
export function toPostHogDashboard(local: any): any {
  return {
    name: local.name,
    description: local.description ?? '',
    tags: local.tags ?? [],
  };
}

export async function applyPlan(options: ApplyOptions): Promise<ApplyResult> {
  const { root, client, plan, dryRun = false, deleteOrphans = false } = options;
  const result: ApplyResult = { applied: 0, failed: 0, errors: [] };
  const insightSlugToId = new Map<string, number>();
  const createdInsightIds = new Set<number>();

  // Pre-populate insight slug→id map from existing posthog_ids (for dashboards referencing already-synced insights).
  for (const item of plan.update.filter((p) => p.kind === 'insight')) {
    insightSlugToId.set(item.local.slug, item.remoteId!);
  }

  // Apply order: cohorts → insights → dashboards. Creates within a tier before updates.
  const tiers: Array<{ kind: Kind; create: PlanItem[]; update: PlanItem[] }> = [
    { kind: 'cohort', create: plan.create.filter((p) => p.kind === 'cohort'), update: plan.update.filter((p) => p.kind === 'cohort') },
    { kind: 'insight', create: plan.create.filter((p) => p.kind === 'insight'), update: plan.update.filter((p) => p.kind === 'insight') },
    { kind: 'dashboard', create: plan.create.filter((p) => p.kind === 'dashboard'), update: plan.update.filter((p) => p.kind === 'dashboard') },
  ];

  const dashboardSlugToId = new Map<string, number>();
  // Pre-populate dashboard slug→id map from existing posthog_ids (for wiring pass below).
  for (const item of plan.update.filter((p) => p.kind === 'dashboard')) {
    dashboardSlugToId.set(item.local.slug, item.remoteId!);
  }

  for (const tier of tiers) {
    for (const item of tier.create) {
      if (dryRun) continue;
      // Resolve tile slugs outside the try — unknown insight slug is a data error
      // that must surface, not a per-item network failure. We don't actually send
      // the resolved tiles to PostHog (dashboards' tiles field is read-only on
      // create/update; the wiring pass below sets each insight's `dashboards` field
      // instead), but resolving here gives early validation.
      if (item.kind === 'dashboard') resolveTiles(item.local, insightSlugToId);
      try {
        let created: any;
        if (item.kind === 'cohort') created = await client.createCohort(item.local);
        else if (item.kind === 'insight') created = await client.createInsight(toPostHogInsight(item.local));
        else created = await client.createDashboard(toPostHogDashboard(item.local));
        if (item.kind === 'insight') {
          insightSlugToId.set(item.local.slug, created.id);
          createdInsightIds.add(created.id);
        }
        if (item.kind === 'dashboard') dashboardSlugToId.set(item.local.slug, created.id);
        // Writeback posthog_id into local JSON.
        if (item.path) {
          const fullPath = join(root, item.path);
          await atomicWriteJson(fullPath, { ...item.local, posthog_id: created.id });
        }
        result.applied += 1;
      } catch (err) {
        result.failed += 1;
        result.errors.push({
          kind: item.kind,
          slug: item.local.slug,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    for (const item of tier.update) {
      if (dryRun) continue;
      if (item.kind === 'dashboard') resolveTiles(item.local, insightSlugToId);
      try {
        if (item.kind === 'cohort') await client.updateCohort(item.remoteId!, item.local);
        else if (item.kind === 'insight') await client.updateInsight(item.remoteId!, toPostHogInsight(item.local));
        else await client.updateDashboard(item.remoteId!, toPostHogDashboard(item.local));
        result.applied += 1;
      } catch (err) {
        result.failed += 1;
        result.errors.push({
          kind: item.kind,
          slug: item.local.slug,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  // Both the dashboard and the insight must belong to this sync. Operators can
  // attach their own tiles even to dashboards managed in the repository.
  if (!dryRun && dashboardSlugToId.size > 0) {
    try {
      const localDashboards = await loadLocalDir(root, 'dashboards', DashboardLocal);
      const managed = new Set(dashboardSlugToId.values());
      const managedInsights = new Set(insightSlugToId.values());
      const desired = new Map<number, number[]>();
      for (const { data: dashboard } of localDashboards) {
        const dashboardId = dashboardSlugToId.get(dashboard.slug);
        if (dashboardId === undefined) continue;
        for (const tile of dashboard.tiles) {
          const insightId = insightSlugToId.get(tile.insight);
          if (insightId === undefined) throw new Error(`Unknown insight ${tile.insight}`);
          const memberships = desired.get(insightId) ?? [];
          if (!memberships.includes(dashboardId)) memberships.push(dashboardId);
          desired.set(insightId, memberships);
        }
      }
      // Read current memberships after metadata writes rather than applying stale
      // plan snapshots to unrelated operator-managed dashboards.
      const current = new Map((await client.listInsights()).map(insight => [insight.id, insight]));
      for (const id of desired.keys()) {
        if (!current.has(id)) {
          if (!createdInsightIds.has(id)) throw new Error(`Cannot read memberships for insight ${id}`);
          current.set(id, { id, name: `insight ${id}`, dashboards: [] });
        }
      }
      for (const insight of current.values()) {
        if (!managedInsights.has(insight.id)) continue;
        if (!Array.isArray(insight.dashboards)) throw new Error(`Cannot read memberships for insight ${insight.id}`);
        const before = insight.dashboards;
        const after = [...new Set([...before.filter(id => !managed.has(id)), ...(desired.get(insight.id) ?? [])])];
        if (before.length === after.length && before.every(id => after.includes(id))) continue;
        try {
          await client.updateInsight(insight.id, { dashboards: after });
        } catch (err) {
          result.failed += 1;
          result.errors.push({ kind: 'insight', slug: `${insight.name} (wiring)`, error: err instanceof Error ? err.message : String(err) });
        }
      }
    } catch (err) {
      result.failed += 1;
      result.errors.push({ kind: 'dashboard', slug: '(wiring)', error: err instanceof Error ? err.message : String(err) });
    }
  }

  if (deleteOrphans && !dryRun) {
    for (const item of plan.orphan) {
      try {
        if (item.kind === 'cohort') await client.deleteCohort(item.remote.id);
        else if (item.kind === 'insight') await client.deleteInsight(item.remote.id);
        else await client.deleteDashboard(item.remote.id);
      } catch (err) {
        result.errors.push({
          kind: item.kind,
          slug: `(orphan id=${item.remote.id})`,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return result;
}

import { fileURLToPath } from 'node:url';
import { dirname, resolve as resolvePath } from 'node:path';
import { ph } from './client.js';

export async function fetchAllPages<T>(fetchPage: (offset: number, limit: number) => Promise<{ results: T[]; next?: string | null }>): Promise<T[]> {
  const result: T[] = [];
  for (;;) {
    const page = await fetchPage(result.length, 100);
    if (!Array.isArray(page.results)) throw new Error('Invalid PostHog list response');
    result.push(...page.results);
    if (!page.next) return result;
    if (page.results.length === 0) throw new Error('PostHog pagination did not advance');
  }
}

function makeRealClient(): SyncClient {
  const c = ph();
  const ok = <T>(r: { data?: T; error?: unknown }, op: string): T => {
    if (r.error || r.data === undefined) {
      throw new Error(`PostHog ${op} failed: ${JSON.stringify(r.error)}`);
    }
    return r.data;
  };
  const listAll = async (path: string): Promise<any[]> => fetchAllPages(async (offset, limit) => {
    const response = await c.GET(path as any, { params: { query: { limit, offset } } } as any);
    return ok(response as any, `list ${path}`) as { results: any[]; next?: string | null };
  });
  return {
    listDashboards: () => listAll('/dashboards/'),
    listInsights: () => listAll('/insights/'),
    listCohorts: () => listAll('/cohorts/'),
    createDashboard: async (body) => ok(await c.POST('/dashboards/' as any, { body } as any), 'create dashboard') as RemoteDashboard,
    createInsight: async (body) => ok(await c.POST('/insights/' as any, { body } as any), 'create insight') as RemoteInsight,
    createCohort: async (body) => ok(await c.POST('/cohorts/' as any, { body } as any), 'create cohort') as RemoteCohort,
    updateDashboard: async (id, body) => ok(await c.PATCH(`/dashboards/{id}/` as any, { params: { path: { id } }, body } as any), 'update dashboard') as RemoteDashboard,
    updateInsight: async (id, body) => ok(await c.PATCH(`/insights/{id}/` as any, { params: { path: { id } }, body } as any), 'update insight') as RemoteInsight,
    updateCohort: async (id, body) => ok(await c.PATCH(`/cohorts/{id}/` as any, { params: { path: { id } }, body } as any), 'update cohort') as RemoteCohort,
    deleteDashboard: async (id) => { await c.DELETE(`/dashboards/{id}/` as any, { params: { path: { id } } } as any); },
    deleteInsight: async (id) => { await c.DELETE(`/insights/{id}/` as any, { params: { path: { id } } } as any); },
    deleteCohort: async (id) => { await c.DELETE(`/cohorts/{id}/` as any, { params: { path: { id } } } as any); },
  };
}

function formatPlanSummary(plan: SyncPlan): string {
  const lines: string[] = [];
  for (const item of plan.create) lines.push(`[create]  ${item.kind} ${item.local.slug}`);
  for (const item of plan.update) lines.push(`[update]  ${item.kind} ${item.local.slug}  (posthog_id=${item.remoteId})`);
  for (const item of plan.orphan) lines.push(`[orphan]  ${item.kind} "${item.remote.name}" (posthog_id=${item.remote.id})`);
  if (lines.length === 0) lines.push('(nothing to do)');
  return lines.join('\n');
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const wantPlan = args.includes('--plan');
  const wantApply = args.includes('--apply');
  const deleteOrphans = args.includes('--delete-orphans');
  if (!wantPlan && !wantApply) {
    console.error('Usage: sync.ts (--plan | --apply [--delete-orphans])');
    return 1;
  }
  if (wantPlan && wantApply) {
    console.error('Cannot combine --plan and --apply');
    return 1;
  }

  const here = dirname(fileURLToPath(import.meta.url));
  const root = resolvePath(here);  // tools/posthog/

  let client: SyncClient;
  try {
    client = makeRealClient();
  } catch (err) {
    console.error(`Failed to initialize PostHog client: ${err instanceof Error ? err.message : err}`);
    return 1;
  }

  let plan: SyncPlan;
  try {
    plan = await computePlan({ root, client });
  } catch (err) {
    console.error(`Plan computation failed: ${err instanceof Error ? err.message : err}`);
    return 1;
  }

  console.log(formatPlanSummary(plan));

  if (wantPlan) return 0;

  const result = await applyPlan({ root, client, plan, deleteOrphans });
  console.log(`\napplied: ${result.applied}, failed: ${result.failed}`);
  if (result.errors.length > 0) {
    for (const e of result.errors) {
      console.error(`  ${e.kind} ${e.slug}: ${e.error}`);
    }
    return 1;
  }

  // Helpful next-step hint after apply with writeback.
  // A create item is "written back" only if it succeeded (not in result.errors).
  const failedSlugs = new Set(result.errors.map((e) => e.slug));
  const writeback = plan.create.filter((p) => !failedSlugs.has(p.local.slug));
  if (writeback.length > 0) {
    const slugs = writeback.map((p) => p.local.slug).join(', ');
    console.log(`\nWriteback complete. Commit with:`);
    console.log(`  git add tools/posthog/{dashboards,insights,cohorts}/`);
    console.log(`  git commit -m "chore(posthog): writeback ids for ${slugs}"`);
  }
  return 0;
}

// Only run main when executed directly (not when imported by tests).
const isDirectRun =
  process.argv[1] !== undefined &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main().then((code) => process.exit(code));
}
