// Runs the proxy on its own port for local development. In production, mount
// `createAgentCoreProxy()` on a route of the server that already serves your
// application, so the browser calls its own origin.
import { createServer } from 'node:http';

import { createAgentCoreProxy } from './proxy.mjs';

const { AGENTCORE_RUNTIME_ARN, AWS_REGION, AGENTCORE_QUALIFIER, ALLOWED_ORIGINS = 'http://localhost:4200', PORT = '8787' } = process.env;

const allowedOrigins = ALLOWED_ORIGINS.split(',').map((origin) => origin.trim());

const proxy = createAgentCoreProxy({
  runtimeArn: AGENTCORE_RUNTIME_ARN,
  region: AWS_REGION,
  qualifier: AGENTCORE_QUALIFIER,
  allowedOrigins,
  // One trusted developer on loopback. Never deploy this stub.
  authorizeThread: async () => 'local-demo',
});

createServer((req, res) => {
  // Only needed because this development server is on a different port from
  // the application. A same-origin route needs no CORS headers.
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'origin');
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type, accept' });
    return res.end();
  }
  if (req.url?.split('?')[0] !== '/agent') {
    res.writeHead(404).end();
    return;
  }
  proxy(req, res);
}).listen(Number(PORT), '127.0.0.1', () => console.log(`AgentCore proxy on http://127.0.0.1:${PORT}/agent`));
