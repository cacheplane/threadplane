import { createServer } from 'node:http';
import { Readable } from 'node:stream';

// Runs on your server. The browser calls /api/...; only this process holds
// the deployment URL and its key.
const UPSTREAM = process.env['AGENT_SERVER_URL'] ?? '';
const API_KEY = process.env['AGENT_SERVER_API_KEY'] ?? '';
const ALLOWED = /^\/api\/(threads|runs|assistants)(\/|$)/;

createServer(async (req, res) => {
  const path = req.url ?? '';
  if (!ALLOWED.test(path) || path.includes('..')) {
    res.writeHead(404).end();
    return;
  }
  // Authenticate your own user here, before spending the deployment key.
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const upstream = await fetch(UPSTREAM + path.slice('/api'.length), {
    method: req.method,
    headers: {
      'content-type': req.headers['content-type'] ?? 'application/json',
      'x-api-key': API_KEY,
    },
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  });
  res.writeHead(upstream.status, {
    'content-type': upstream.headers.get('content-type') ?? 'application/json',
    'cache-control': 'no-store',
  });
  // Pipe, never buffer: the reply is a server-sent event stream.
  if (upstream.body) Readable.fromWeb(upstream.body as never).pipe(res);
  else res.end();
}).listen(8787);
