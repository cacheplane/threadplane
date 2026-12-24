/**
 * Local e2e only: serves the built app and puts the real Python graph behind
 * it, with the model replaced by aimock replay. No request leaves the machine
 * and no model is ever called.
 *
 *   /            dist/examples/chat/react (run `nx build examples-chat-react`)
 *   /api/*       `langgraph dev` for examples/chat/python, through the
 *                recording proxy the React cockpit examples use
 *   /__ready     200 once the graph answers; starts the backend on first use
 *   /__requests  every /api request the page made, in order
 *   /__hold/stream, /__release, /__lifetime
 *                hold a run's stream part-way and let it go again
 *
 * The model's journal is aimock's own: GET http://127.0.0.1:5342/__aimock/journal.
 *
 * The recorded answers are the Angular example's, so both apps replay the
 * same model output: examples/chat/angular/e2e/fixtures/generative-ui.json.
 */
import { createServer } from 'node:http';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAimockBackend } from '../../../../scripts/react-cockpit/aimock-backend.mjs';
import { createLanggraphProxy } from '../../../../scripts/react-cockpit/langgraph-proxy.mjs';

export const PORT = 4341;
export const LANGGRAPH_PORT = 5341;
export const AIMOCK_PORT = 5342;

const repoRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../..'
);
const root = resolve(repoRoot, 'dist/examples/chat/react');
// The backend reads every .json of one directory, in name order.
const fixtures = mkdtempSync(join(tmpdir(), 'examples-chat-react-fixtures-'));
copyFileSync(
  resolve(repoRoot, 'examples/chat/angular/e2e/fixtures/generative-ui.json'),
  join(fixtures, 'generative-ui.json')
);
const backend = createAimockBackend({
  root: repoRoot,
  backend: {
    kind: 'aimock-langgraph',
    python: 'examples/chat/python',
    fixtures,
    langgraphPort: LANGGRAPH_PORT,
    aimockPort: AIMOCK_PORT,
  },
});
const proxy = createLanggraphProxy({
  upstream: `http://127.0.0.1:${LANGGRAPH_PORT}`,
  ready: () => backend.ensure(),
});
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
};

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (await proxy(request, response, pathname)) return;
  if (pathname.startsWith('/api/') || pathname.startsWith('/__')) {
    response.writeHead(404);
    return response.end();
  }
  if (!existsSync(resolve(root, 'index.html'))) {
    response.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
    return response.end(
      'The app is not built. Run `npx nx build examples-chat-react`.\n'
    );
  }
  const file = resolve(
    root,
    decodeURIComponent(pathname.slice(1)) || 'index.html'
  );
  if (file !== root && !file.startsWith(root + sep)) {
    response.writeHead(404);
    return response.end();
  }
  let content;
  try {
    content = readFileSync(file);
  } catch {
    response.writeHead(404);
    return response.end();
  }
  response.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  });
  response.end(content);
});

// Playwright stops this process; the Python server must not outlive it.
const stop = () => {
  server.close();
  void backend.close().finally(() => {
    rmSync(fixtures, { recursive: true, force: true });
    process.exit(0);
  });
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

server.listen(PORT, '127.0.0.1');
