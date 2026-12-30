import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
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
  PYTHONPATH: [
    resolve('packages/threadplane-middleware/src'),
    resolve(base),
  ].join(delimiter),
};

async function check(file: string, args: string[], token?: string) {
  const { stdout } = await promisify(execFile)(file, args, {
    timeout: 60_000,
    env: token ? { ...clean, TP_TOKEN: token } : clean,
  });
  console.log(stdout.trim());
}

export async function start(
  kind: keyof typeof commands,
  broker: Broker,
  endpoint: string
) {
  const [file, ...args] = commands[kind];
  const token = secret();
  const authorization = 'Bearer ' + token;
  const scope = {
    principal: randomUUID(),
    deployment: randomUUID(),
    worker: randomUUID(),
  };
  broker.workers.set(authorization, scope);
  const child = spawn(file, args, {
    env: { ...clean, TP_BROKER: endpoint, TP_TOKEN: token },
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
          return check(native, ['-B', base + 'native/negative.py', url], token);
        if (kind === 'agui') return check(agui, ['-B', base + 'agui/probe.py']);
        return check(process.execPath, [
          '--import',
          'tsx',
          base + 'node/probe.ts',
        ]);
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
export type Host = Awaited<ReturnType<typeof start>>;
