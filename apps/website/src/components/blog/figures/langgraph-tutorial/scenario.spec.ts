// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LangGraphThreadsClient } from '@threadplane/langgraph';
import { beforeAll, describe, expect, it } from 'vitest';
import { langGraphScenario as s, type ThreadStep } from './scenario';

const repo = join(__dirname, '../../../../../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');
const post = read(
  'apps/website/content/blog/2026-08-13-angular-chat-app-tutorial-with-langchain-langgraph.mdx'
);
const routing = read('libs/angular/chat/src/lib/routing/thread-routing.ts');
const sidebar = read(
  'libs/angular/chat/threads/src/chat-thread-sidebar.component.ts'
);
const code = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

/** The real LangGraph thread directory over a server holding `server`. */
async function directory(server: ThreadStep['server']) {
  // A lazy-loaded library: imported dynamically, as lint requires.
  const { createLangGraphThreadDirectory } = await import(
    '@threadplane/langgraph'
  );
  const threads = {
    search: async () =>
      server.map((thread) => ({
        thread_id: thread.id,
        metadata: thread.title ? { title: thread.title } : {},
      })),
    get: async (id: string) => {
      const thread = server.find((item) => item.id === decodeURIComponent(id));
      if (!thread) throw Object.assign(new Error('Not found'), { status: 404 });
      return {
        thread_id: thread.id,
        metadata: thread.title ? { title: thread.title } : {},
      };
    },
  };
  return createLangGraphThreadDirectory({
    client: { threads } as unknown as LangGraphThreadsClient,
    projects: false,
    titleFallback: s.titleFallback,
  });
}

async function rowsAfterRefresh(server: ThreadStep['server']) {
  const threads = await directory(server);
  await threads.refresh();
  return threads
    .getSnapshot()
    .threads.map((thread) => ({ id: thread.id, title: thread.title }));
}

/** The sidebar refreshes when it mounts and when a run ends. */
const refreshes = (step: ThreadStep) =>
  ['mount', 'open-link', 'run-end', 'run'].includes(step.event);

describe('LangGraph tutorial figures scenario', () => {
  // The first import transforms the whole library; give it room once.
  beforeAll(() => import('@threadplane/langgraph'), 60_000);

  it('keeps the URL and the signal in step, the way the routing helper does', () => {
    expect(routing).toContain(
      "const defaultToCommands = (id: string | null): unknown[] => (id ? ['/', id] : ['/']);"
    );
    expect(routing).toContain(
      'return seg.length ? seg[seg.length - 1] : null;'
    );
    for (const step of s.steps) {
      expect(step.url).toBe(step.active === null ? '/' : '/' + step.active);
    }
  });

  it('keeps the ID only in the URL and replaces a stale link', () => {
    expect(code(routing)).not.toContain('localStorage');
    expect(routing).toContain(
      'void router.navigate(toCommands(null), { ...extras, replaceUrl: true });'
    );
    const stale = s.steps.at(-1);
    expect(stale?.event).toBe('open-link');
    expect(stale?.active).toBeNull();
    expect(stale?.server.map((thread) => thread.id)).not.toContain(
      s.ids.deleted
    );
  });

  it('validate() is true for a saved thread and false for a deleted one, through the real directory', async () => {
    const threads = await directory(s.steps.at(-1)?.server ?? []);
    const validate = (id: string) => threads.get(id).then(Boolean);
    await expect(validate(s.ids.juniper)).resolves.toBe(true);
    await expect(validate(s.ids.deleted)).resolves.toBe(false);
  });

  it('changes the sidebar only when it refreshes, and shows what the directory makes of the server', async () => {
    expect(sidebar).toContain(
      "if (agent === lastAgent && lastStatus === 'running' && status !== 'running') {"
    );
    let rows: ThreadStep['rows'] = [];
    for (const step of s.steps) {
      if (refreshes(step)) rows = await rowsAfterRefresh(step.server);
      expect(step.rows, step.action).toEqual(rows);
      expect(step.status === 'running', step.action).toBe(
        step.event === 'run-start'
      );
    }
  });

  it('shows the fallback title for a thread whose title isn’t written yet', async () => {
    const midRun = s.steps.find((step) => step.event === 'run-start');
    expect(midRun?.server.every((thread) => thread.title === null)).toBe(true);
    expect(
      (await rowsAfterRefresh(midRun?.server ?? [])).map((row) => row.title)
    ).toEqual([s.titleFallback]);
    expect(post).toContain(`titleFallback: '${s.titleFallback}'`);
  });

  it('uses the sidebar’s own empty label', () => {
    expect(sidebar).toContain(`empty: '${s.emptyLabel}',`);
  });

  it('describes the two reads the libraries make', () => {
    expect(read('libs/langgraph/src/runtime/thread-directory.ts')).toContain(
      'client.threads.search({ limit: 50, offset: 0, signal })'
    );
    expect(
      read('libs/langgraph/src/runtime/fetch-stream.transport.ts')
    ).toContain('return await this.client.threads.getHistory(threadId, {');
    expect(read('libs/langgraph/src/runtime/thread-metadata.ts')).toContain(
      "const title = metadata['title'];"
    );
    expect(s.reads.sidebar.rows).toEqual(
      s.steps.at(-1)?.rows.map((row) => row.title)
    );
    expect(s.reads.chat.messages).toEqual(
      s.steps.find((step) => step.active === s.ids.juniper)?.chat
    );
  });

  it('pins what the threads example locks, and the post installs it', () => {
    // The versions come from uv.lock, so the post says "locks", not "pins".
    expect(post).toContain('locks these versions:');
    const lock = read('cockpit/chat/threads/python/uv.lock');
    for (const [name, version] of Object.entries(s.pins)) {
      expect(lock).toMatch(
        new RegExp(
          `name = "${name}"\\nversion = "${version.replace(/\./g, '\\.')}"`
        )
      );
      expect(post).toContain(
        `${name}${name === 'langgraph-cli' ? '[inmem]' : ''}==${version}`
      );
    }
    expect(post).toContain(
      `@threadplane/angular@${s.threadplaneVersion} @threadplane/langgraph@${s.threadplaneVersion}`
    );
  });

  it('titles threads the way the threads example does', () => {
    const example = read('cockpit/chat/threads/python/src/graph.py');
    for (const line of [
      'from langgraph.constants import TAG_NOSTREAM',
      'tags=[TAG_NOSTREAM]',
      'get_client(url=',
      'os.environ.get("LANGGRAPH_API_URL")',
      'await client.threads.get(thread_id)',
      'if (thread.get("metadata") or {}).get("title"):',
      'metadata={"title": ',
      'except Exception',
    ]) {
      expect(example, line).toContain(line);
      expect(post, line).toContain(line);
    }
  });

  it('matches the post', () => {
    expect(post).toContain('<ThreadUrlFigure />');
    expect(post).toContain('<TwoReadsFigure />');
    expect(post).toContain(
      'validate: (id) => this.threads.getThread(id).then(Boolean),'
    );
  });

  it('the figures render whole literals rather than building words around values', () => {
    for (const file of ['ThreadUrlFigure.tsx', 'TwoReadsFigure.tsx']) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      const phrases = [...source.matchAll(/`([^`]*)`/g)]
        .map(([, body]) => body)
        .filter(
          (body) =>
            body.includes('${') &&
            /[A-Za-z]/.test(body.replace(/\$\{[^}]*\}/g, ''))
        );
      expect(phrases, file).toEqual([]);
    }
  });
});
