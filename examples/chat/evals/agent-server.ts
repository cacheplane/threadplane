import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const python = resolve(dirname(fileURLToPath(import.meta.url)), '../python');

export interface AgentServer {
  readonly url: string;
  stop(): Promise<void>;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done, failed) => {
    server.once('error', failed);
    server.listen(0, '127.0.0.1', done);
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('No port could be reserved.');
  await new Promise<void>((done) => server.close(() => done()));
  return address.port;
}

/** Ends the whole process group: `uv` starts Python, which starts the server. */
async function terminate(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid)
    return;
  const closed = new Promise<void>((done) => child.once('close', () => done()));
  const signal = (name: NodeJS.Signals) => {
    try {
      process.kill(-(child.pid as number), name);
    } catch {
      /* The group is already gone. */
    }
  };
  signal('SIGTERM');
  const forced = setTimeout(() => signal('SIGKILL'), 5000);
  await closed;
  clearTimeout(forced);
}

/**
 * The agent an evaluation runs against. `AGENT_URL` names one that is already
 * running; without it this starts the example's own `langgraph dev`, which
 * calls the real model with the `OPENAI_API_KEY` in the environment.
 */
export async function startAgentServer(): Promise<AgentServer> {
  const existing = process.env['AGENT_URL'];
  if (existing) return { url: existing, stop: async () => undefined };
  if (!process.env['OPENAI_API_KEY'])
    throw new Error('Set OPENAI_API_KEY: this evaluation calls the real model.');

  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  let output = '';
  const child = spawn(
    'uv',
    ['run', 'langgraph', 'dev', '--host', '127.0.0.1', '--port', String(port), '--no-browser', '--no-reload'],
    {
      cwd: python,
      env: {
        ...process.env,
        LANGGRAPH_API_URL: url,
        // The runs under evaluation are sent to the judge, not to a trace project.
        LANGSMITH_TRACING: 'false',
        LANGCHAIN_TRACING_V2: 'false',
        LANGGRAPH_CLI_NO_ANALYTICS: '1',
      },
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  for (const stream of [child.stdout, child.stderr])
    stream?.on('data', (chunk) => {
      output = (output + String(chunk)).slice(-20_000);
    });

  const deadline = Date.now() + 120_000;
  for (;;) {
    if (child.exitCode !== null || Date.now() > deadline) {
      await terminate(child);
      throw new Error(`langgraph dev did not start.\n${output.slice(-4000)}`);
    }
    try {
      if ((await fetch(`${url}/ok`, { signal: AbortSignal.timeout(1000) })).ok)
        break;
    } catch {
      /* The server is still starting. */
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  return { url, stop: () => terminate(child) };
}
