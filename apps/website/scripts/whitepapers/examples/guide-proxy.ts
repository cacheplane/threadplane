import { createServer } from 'node:http';
import { Readable } from 'node:stream';

// Runs on your server. The browser calls /api/...; only this process holds
// the deployment URL and its key.
const UPSTREAM = process.env['AGENT_SERVER_URL'] ?? '';
const API_KEY = process.env['AGENT_SERVER_API_KEY'] ?? '';
const ALLOWED = /^\/api\/(threads|runs|assistants)(\/|$)/;

// Check the decoded path: fetch() resolves an encoded `%2e%2e` as a parent
// segment, which would step outside the allow-list.
function permitted(path: string): boolean {
  try {
    const decoded = decodeURIComponent(path);
    return (
      ALLOWED.test(decoded) &&
      !/[\\\s]/.test(decoded) &&
      !decoded.includes('//') &&
      !decoded.split('/').some((part) => part === '.' || part === '..')
    );
  } catch {
    return false;
  }
}

createServer(async (req, res) => {
  const [path, query] = (req.url ?? '').split('?', 2);
  if (!permitted(path)) {
    res.writeHead(404).end();
    return;
  }
  // Authenticate your own user here, before spending the deployment key.
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const target = UPSTREAM + path.slice('/api'.length) + (query ? `?${query}` : '');
    const upstream = await fetch(target, {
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
    if (!upstream.body) {
      res.end();
      return;
    }
    // Pipe, never buffer: the reply is a server-sent event stream.
    Readable.fromWeb(upstream.body as never)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch {
    // One unreachable upstream must fail one request, not the process.
    if (res.headersSent) res.destroy();
    else res.writeHead(502).end();
  }
}).listen(8787);
