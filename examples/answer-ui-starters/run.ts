// Local only. Disable ambient tracing before any provider or SDK imports.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { delimiter, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

for (const key of Object.keys(process.env)) {
  if (/^(LANGCHAIN|LANGSMITH)_/.test(key)) delete process.env[key];
}
process.env.LANGCHAIN_CALLBACKS_BACKGROUND = 'false';

const loopback = '127.0.0.1';
const base = 'examples/answer-ui-starters/python';

async function listen(server: ReturnType<typeof createServer>) {
  server.listen(0, loopback);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('No local port');
  return address.port;
}

async function start(transport: 'native' | 'ag-ui', python: boolean) {
  if (!python) {
    const { server } = await import('./typescript/server');
    const host = server(transport);
    const port = await listen(host);
    return { url: 'http://' + loopback + ':' + port, stop: () => host.close() };
  }

  const probe = createServer();
  const port = await listen(probe);
  await new Promise<void>((done) => probe.close(() => done()));
  const url = 'http://' + loopback + ':' + port;
  const native = transport === 'native';
  const bin = resolve(
    native
      ? 'examples/chat/python/.venv/bin'
      : 'examples/ag-ui/python/.venv/bin'
  );
  const child = spawn(
    resolve(bin, native ? 'langgraph' : 'uvicorn'),
    [
      ...(native
        ? ['dev', '--no-browser', '--no-reload']
        : ['ag_ui_server:app', '--log-level', 'warning']),
      '--host',
      loopback,
      '--port',
      String(port),
    ],
    {
      cwd: base,
      env: {
        PATH: process.env.PATH,
        TMPDIR: process.env.TMPDIR,
        PYTHONPATH: [
          resolve('packages/threadplane-middleware/src'),
          resolve(base),
        ].join(delimiter),
        PYTHONDONTWRITEBYTECODE: '1',
        LANGGRAPH_CLI_NO_ANALYTICS: '1',
        LANGGRAPH_NO_VERSION_CHECK: '1',
        LOG_LEVEL: 'WARNING',
        LANGSMITH_TRACING: 'false',
        LANGCHAIN_TRACING_V2: 'false',
      },
      stdio: ['ignore', 'inherit', 'inherit'],
    }
  );
  const stop = () => {
    child.kill('SIGTERM');
  };
  process.once('exit', stop);
  child.on('exit', () => process.off('exit', stop));
  await once(child, 'spawn');
  try {
    const deadline = Date.now() + 120000;
    while (
      Date.now() < deadline &&
      child.exitCode === null &&
      !child.signalCode
    ) {
      const response = await fetch(url + (native ? '/ok' : '/openapi.json'), {
        signal: AbortSignal.timeout(1500),
      }).catch(() => undefined);
      if (response?.ok) return { url, stop };
      await wait(100);
    }
    throw Error('Python starter failed to start');
  } catch (error) {
    stop();
    throw error;
  }
}

const starters = ['native-ts', 'ag-ui-ts', 'native-python', 'ag-ui-python'];
async function main() {
  const choice = process.argv[2];
  if (choice && !starters.includes(choice))
    throw Error('Unknown starter ' + choice);
  const serve = choice && process.argv.includes('--serve');
  for (const name of choice ? [choice] : starters) {
    const transport = name.startsWith('native') ? 'native' : 'ag-ui';
    const host = await start(transport, name.endsWith('python'));
    console.log(name, host.url + (transport === 'native' ? '' : '/agent'));
    if (serve) {
      process.once('SIGINT', host.stop);
      process.once('SIGTERM', host.stop);
      return;
    }
    try {
      const { replay } = await import('./verify');
      await replay(transport, host.url);
    } finally {
      host.stop();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
