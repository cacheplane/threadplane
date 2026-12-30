import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { delimiter, resolve } from 'node:path';
import { Broker, http, secret } from './broker';

const base = 'examples/answer-ui-integration/';
const native = 'examples/chat/python/.venv/bin/python';
const agui = 'examples/ag-ui/python/.venv/bin/python';
const commands = {
  native: [native, '-B', base + 'native/server.py'],
  agui: [agui, '-B', base + 'agui/probe.py', '--serve'],
  node: [process.execPath, '--import', 'tsx', base + 'node/worker.ts'],
};
const clean = {
  PATH: process.env.PATH,
  TMPDIR: process.env.TMPDIR,
  LANG: 'en_US.UTF-8',
  LANGSMITH_TRACING: 'false',
  LANGCHAIN_TRACING_V2: 'false',
  LANGGRAPH_CLI_NO_ANALYTICS: '1',
  PYTHONDONTWRITEBYTECODE: '1',
};

const run = promisify(execFile);
let installed: Promise<NodeJS.ProcessEnv> | undefined;

// Both examples use Hatchling, so their normal uv sync primes the build
// cache. Build a fresh wheel once and leave both locked environments intact.
async function installMiddleware() {
  const work = mkdtempSync(resolve(tmpdir(), 'answer-ui-worker-'));
  process.once('exit', () => rmSync(work, { recursive: true, force: true }));
  const site = resolve(work, 'site');
  const uv = (...args: string[]) =>
    run(
      'uv',
      [
        ...args,
        '--python',
        resolve(native),
        '--offline',
        '--no-python-downloads',
        '--no-config',
      ],
      {
        timeout: 60_000,
        env: {
          ...clean,
          HOME: process.env.HOME,
          UV_CACHE_DIR: process.env.UV_CACHE_DIR,
          XDG_CACHE_HOME: process.env.XDG_CACHE_HOME,
        },
      }
    );
  await uv(
    'build',
    '--wheel',
    '--out-dir',
    work,
    'packages/threadplane-middleware'
  );
  const wheels = readdirSync(work).filter((file) => file.endsWith('.whl'));
  assert.equal(wheels.length, 1);
  await uv(
    'pip',
    'install',
    '--no-index',
    '--no-deps',
    '--no-cache',
    '--target',
    site,
    resolve(work, wheels[0])
  );
  const env = {
    ...clean,
    PYTHONNOUSERSITE: '1',
    PYTHONPATH: [site, resolve(base)].join(delimiter),
  };
  // Detect a missing wheel module even if the example venv has an older
  // copy under the same Python namespace.
  for (const python of [native, agui]) {
    await run(
      python,
      [
        '-B',
        '-c',
        `
import sys
from importlib.metadata import distribution
from importlib.util import find_spec
from pathlib import Path
site = Path(sys.argv[1]).resolve()
assert distribution("threadplane-middleware").locate_file("").resolve() == site
for module in ("answer_ui", "answer_ui.receiver", "langgraph"):
    assert Path(find_spec("threadplane.middleware." + module).origin).resolve().is_relative_to(site)
`,
        site,
      ],
      { env, timeout: 60_000 }
    );
  }
  console.log('Python workers installed ' + wheels[0]);
  return env;
}

async function check(file: string, args: string[], env: NodeJS.ProcessEnv) {
  const { stdout } = await run(file, args, {
    timeout: 60_000,
    env,
  });
  console.log(stdout.trim());
}

export async function start(
  kind: keyof typeof commands,
  broker: Broker,
  endpoint: string
) {
  const [file, ...args] = commands[kind];
  const env =
    kind === 'node' ? clean : await (installed ??= installMiddleware());
  const token = secret();
  const authorization = 'Bearer ' + token;
  const scope = {
    principal: randomUUID(),
    deployment: randomUUID(),
    worker: randomUUID(),
  };
  broker.workers.set(authorization, scope);
  const child = spawn(file, args, {
    env: { ...env, TP_BROKER: endpoint, TP_TOKEN: token },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  const logs: Buffer[] = [];
  child.stderr.on('data', (data) => logs.push(data));
  const lines = createInterface({ input: child.stdout });
  async function stop() {
    broker.workers.delete(authorization);
    child.kill('SIGTERM');
    const force = setTimeout(() => child.kill('SIGKILL'), 5000);
    try {
      await closed;
    } finally {
      clearTimeout(force);
    }
  }
  try {
    const [line] = await Promise.race([
      once(lines, 'line', { signal: AbortSignal.timeout(60_000) }),
      closed.then(() => {
        throw new Error('Worker stopped before listening.');
      }),
    ]);
    lines.on('line', (line) => logs.push(Buffer.from(line)));
    const url: string = JSON.parse(line).url;
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d{1,5}$/);
    assert.ok(child.pid && child.pid !== process.pid);
    const request = (path: string, payload?: object, signal?: AbortSignal) => {
      assert.ok(path.startsWith('/') && new URL(url + path).origin === url);
      return http(url + path, {
        method: payload ? 'POST' : 'GET',
        redirect: 'error',
        headers: {
          authorization,
          'content-type': 'application/json',
          accept: 'text/event-stream, application/json',
        },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: signal ?? AbortSignal.timeout(15_000),
      });
    };
    const unauthenticated = await http(url + '/_audit/test', {
      redirect: 'error',
    });
    assert.equal(unauthenticated.status, 401);
    await unauthenticated.body?.cancel();
    return {
      kind,
      scope,
      request,
      stop,
      logs: () => Buffer.concat(logs).toString(),
      async selfTest() {
        if (kind === 'native')
          return check(native, ['-B', base + 'native/negative.py', url], {
            ...env,
            TP_TOKEN: token,
          });
        if (kind === 'agui')
          return check(agui, ['-B', base + 'agui/probe.py'], env);
        return check(
          process.execPath,
          ['--import', 'tsx', base + 'node/probe.ts'],
          env
        );
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
export type Host = Awaited<ReturnType<typeof start>>;
