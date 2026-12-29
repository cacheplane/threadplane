/**
 * Local e2e only: aimock + the real server for one aimock-backed React cockpit
 * example, owned by `serve.mjs --backend`: `langgraph dev` for LangGraph
 * examples (`aimock-langgraph`), the example's uvicorn `src/server.py` for
 * AG-UI examples (`aimock-ag-ui`), and the deployments/ag-ui-mastra Node
 * service for the Mastra runtime (`aimock-mastra`).
 *
 * Cockpit e2e starts the same backend from its Playwright global setup
 * (libs/e2e-harness). Website e2e reuses the React examples as previews and
 * has no per-example setup, so the static server starts the backend itself,
 * lazily on the first API or control request (the proxy awaits it): loading a
 * preview page boots nothing, so only specs that drive a preview pay for it,
 * and a suite's page loads don't compete with a Python boot for CPU. The child stays in this process's
 * group, so Playwright's webServer teardown stops it with the server.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { LLMock } from 'aimock';

/** Every process below `pid`, deepest first. */
function descendants(pid) {
  let children = [];
  try {
    children = execFileSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean)
      .map(Number);
  } catch {
    // no children
  }
  return children.flatMap((child) => [...descendants(child), child]);
}

function signal(pids, name) {
  for (const pid of pids) {
    try {
      process.kill(pid, name);
    } catch {
      // already gone
    }
  }
}

/**
 * `ps` rows (`pid stat command`) for the processes in `pids` that still exist,
 * zombies included: `kill(pid, 0)` succeeds on a zombie, which no signal can
 * remove, so liveness has to read the state column.
 */
function processes(pids) {
  if (!pids.length) return [];
  try {
    return execFileSync('ps', ['-o', 'pid=,stat=,command=', '-p', pids.join(',')], { encoding: 'utf8' })
      .split('\n')
      .map((row) => row.trim())
      .filter(Boolean);
  } catch {
    return []; // ps exits 1 when none of them exist
  }
}

/** The processes in `pids` that have not exited (zombies count as exited). */
function running(pids) {
  return processes(pids)
    .filter((row) => !row.split(/\s+/)[1].startsWith('Z'))
    .map((row) => Number(row.split(/\s+/)[0]));
}

/**
 * How long the backend gets to exit on SIGTERM before SIGKILL. Every backend
 * here exits in under 1.5 s (measured on macOS and Linux), and nothing it
 * holds needs a graceful flush: it is a disposable test server.
 */
const TERM_GRACE_MS = 3_000;
/** How long SIGKILL gets before close() reports the survivors and moves on. */
const KILL_GRACE_MS = 2_000;
/**
 * A timeout for a caller awaiting close() (a vitest `afterAll`, whose default
 * of 10 s used to equal the old SIGKILL delay): both graces, then headroom
 * for the `ps` polling and aimock's own stop.
 */
export const CLOSE_TIMEOUT_MS = TERM_GRACE_MS + KILL_GRACE_MS + 10_000;

export function createAimockBackend({ root, backend }) {
  let starting;
  let mock;
  let child;
  let output = '';

  let database;
  const port = backend.kind === 'aimock-langgraph' ? backend.langgraphPort : backend.backendPort;
  const label = { 'aimock-langgraph': 'langgraph dev', 'aimock-ag-ui': 'uvicorn', 'aimock-mastra': 'ag-ui-mastra' }[backend.kind];
  async function start() {
    const dir = resolve(root, backend.fixtures);
    // React chat and the Answer UI transcript profiler both replay this graph.
    // Its normal LangGraph config loads .env over the injected model settings.
    let chat;
    if (backend.kind === 'aimock-langgraph' && resolve(root, backend.python) === resolve(root, 'examples/chat/python')) {
      if ((process.env.AIMOCK_MODE ?? 'replay') !== 'replay') throw new Error('Canonical chat requires fixture replay here.');
      const { resolveChatAimockLaunch } = await import('../../libs/e2e-harness/src/aimock-mode.ts');
      chat = resolveChatAimockLaunch(dir);
    }
    const fixtures = readdirSync(dir)
      .filter((file) => file.endsWith('.json'))
      .sort()
      .flatMap((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')).fixtures);
    // Same replay defaults as libs/e2e-harness/src/aimock-runner.ts.
    // A leftover server on the port would answer /ok with a dead aimock behind it.
    const stale = await fetch(`http://127.0.0.1:${port}/ok`).then(() => true, () => false);
    if (stale) throw new Error(`Port ${port} is already serving; stop the leftover server first`);
    mock = new LLMock({ port: backend.aimockPort ?? 0, chunkSize: 4096 });
    mock.addFixturesFromJSON(fixtures);
    await mock.start();
    const model = {
      OPENAI_BASE_URL: `${mock.url}/v1`,
      OPENAI_API_KEY: 'test-not-used',
      LANGSMITH_TRACING: 'false',
    };
    if (backend.kind === 'aimock-mastra') {
      // The service is self-contained (its own package.json and lockfile).
      const service = resolve(root, backend.service);
      if (!existsSync(join(service, 'node_modules')))
        execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: service, stdio: 'ignore' });
      // A fresh LibSQL file per backend: no suspended runs or memory leak in.
      database = mkdtempSync(join(tmpdir(), 'ag-ui-mastra-e2e-'));
      child = spawn(process.execPath, ['server.mjs'], {
        cwd: service,
        env: {
          ...process.env,
          ...model,
          PORT: String(port),
          AG_UI_INTERNAL_TOKEN: backend.headers['x-internal-token'],
          AG_UI_MASTRA_DB_PATH: join(database, 'mastra.db'),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } else
      child = spawn(
        'uv',
        backend.kind === 'aimock-ag-ui'
          ? ['run', 'uvicorn', 'src.server:app', '--port', String(port)]
          : // No reloader: it adds a supervisor and a spawned worker that
            // must both stop, and nothing edits the graph during a run.
            [
              'run', 'langgraph', 'dev',
              ...(chat ? ['--config', chat.langgraphConfig] : []),
              '--port', String(port), '--no-browser', '--no-reload',
            ],
        {
          cwd: resolve(root, backend.python),
          env: chat
            ? chat.backendEnv({ url: mock.url, baseUrl: model.OPENAI_BASE_URL })
            : { ...process.env, ...model },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
    // The server logs to both streams (langgraph's structured log is stdout);
    // keep the tail of both for a failed start or a slow stop.
    const keep = (chunk) => {
      output = (output + chunk).slice(-8192);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) break;
      try {
        if ((await fetch(`http://127.0.0.1:${port}/ok`)).ok) return;
      } catch {
        // not listening yet
      }
      await delay(500);
    }
    process.stderr.write(output);
    throw new Error(`${label} for ${backend.python ?? backend.service} did not become ready`);
  }

  return {
    /** Start once; every caller awaits the same readiness. */
    ensure() {
      starting ??= start();
      return starting;
    },
    /** The backend process (`uv run …` or the Mastra service), once started. */
    get pid() {
      return child?.pid ?? null;
    },
    /** close() resolves within this many milliseconds; use it as the hook timeout. */
    closeTimeout: CLOSE_TIMEOUT_MS,
    async close() {
      // `uv run` may not forward signals to the server it started, and the
      // server can start workers of its own: signal every process under uv,
      // then uv itself, and wait until all of them are gone. A process that
      // outlives the grace is killed and named on stderr with the server's
      // last output, so a slow stop in CI says which process held on.
      if (child?.pid && child.exitCode === null && child.signalCode === null) {
        const started = Date.now();
        let exited = false;
        child.once('exit', () => (exited = true));
        const tree = descendants(child.pid);
        const settled = async (pids, ms) => {
          const deadline = Date.now() + ms;
          while (Date.now() < deadline) {
            if (exited && running(pids).length === 0) return true;
            await delay(50);
          }
          return false;
        };
        signal(tree, 'SIGTERM');
        child.kill('SIGTERM');
        if (!(await settled(tree, TERM_GRACE_MS))) {
          // Anything uv or the server started since the first snapshot, too.
          // (uv's own pid only while it is unreaped: a reaped pid can be reused.)
          const all = [...new Set([...tree, ...(exited ? [] : [...descendants(child.pid), child.pid])])];
          process.stderr.write(
            `[aimock-backend] ${label} did not exit ${TERM_GRACE_MS} ms after SIGTERM; sending SIGKILL to:\n` +
              `${processes(all).join('\n')}\n--- last ${label} output ---\n${output}\n---\n`,
          );
          signal(all, 'SIGKILL');
          if (!(await settled(all, KILL_GRACE_MS)))
            process.stderr.write(
              `[aimock-backend] still running after SIGKILL:\n${processes(running(all)).join('\n')}\n`,
            );
        }
        if (process.env.AIMOCK_BACKEND_TIMING)
          process.stderr.write(`[aimock-backend] ${label} stopped in ${Date.now() - started} ms\n`);
      }
      await mock?.stop();
      if (database) rmSync(database, { recursive: true, force: true });
    },
  };
}
