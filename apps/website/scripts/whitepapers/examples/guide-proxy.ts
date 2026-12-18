import { createServer, type IncomingMessage } from 'node:http';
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

type Authorize = (req: IncomingMessage, body: Buffer) => Promise<boolean>;

export function createProxy(authorize: Authorize) {
  return createServer(async (req, res) => {
    const url = req.url ?? '';
    const path = url.split('?')[0];
    if (!permitted(path)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 1024 * 1024) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk as Buffer);
      }
      const body = Buffer.concat(chunks);
      if (!(await authorize(req, body))) {
        res.writeHead(403).end();
        return;
      }
      const target = UPSTREAM + url.slice('/api'.length);
      const upstream = await fetch(target, {
        redirect: 'error',
        method: req.method,
        headers: {
          'content-type': req.headers['content-type'] ?? 'application/json',
          'x-api-key': API_KEY,
        },
        body: body.length ? body : undefined,
      });
      res.writeHead(upstream.status, {
        'content-type':
          upstream.headers.get('content-type') ?? 'application/json',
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
  });
}
