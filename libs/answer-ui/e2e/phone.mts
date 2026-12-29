import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { parseArgs } from 'node:util';
import { chromium, webkit } from 'playwright';

const {
  values: { host },
} = parseArgs({ options: { host: { type: 'string' } } });
if (
  host !== undefined &&
  (!isIPv4(host) || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host))
)
  throw Error(
    'Supply the private IPv4 address of this computer on a trusted network.'
  );

const root = new URL('../../../dist/playground/answer-ui/', import.meta.url);
const entry = '/' + randomUUID();
const html = readFileSync(new URL('gallery.html', root), 'utf8').replace(
  '</head>',
  `<style>
    #phone-status { display: block; position: sticky; top: 0; z-index: 5;
      background: var(--primary); color: var(--on-primary); padding: 12px;
      border-radius: 8px; font-weight: 600; }
    .tables :is(header, aside, .workbench > .bar, .workbench > details) { display: none; }
    .tables main { grid-template-columns: minmax(0, 1fr); }
    .tables .panels > section { scroll-margin-top: 64px; }
  </style><script type="module" src="${entry}/check.js"></script></head>`
);
const script = readFileSync(new URL('phone-page.mjs', import.meta.url));
const types = new Map([
  ['css', 'text/css'],
  ['js', 'text/javascript'],
  ['wasm', 'application/wasm'],
]);
const stages = [
  'opened',
  'geometry',
  'retry',
  'table',
  'angular',
  'react',
  'passed',
];
const results: string[] = [];

// Never put Vite's source tree, editor or model endpoint on the network.
const server = createServer((req, res) => {
  const path = req.url ?? '';
  const send = (type: string, body: Buffer | string) => {
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  };
  if (req.headers.host === address) {
    if (req.method === 'GET' && path.split('?')[0] === entry) {
      res.setHeader(
        'Set-Cookie',
        'phone=' + entry.slice(1) + '; HttpOnly; SameSite=Strict; Path=/'
      );
      return send('text/html; charset=utf-8', html);
    }
    if (req.method === 'GET' && path === entry + '/check.js')
      return send('text/javascript', script);
    if (
      req.method === 'GET' &&
      req.headers.cookie?.split('; ').includes('phone=' + entry.slice(1))
    ) {
      const match = /^\/assets\/[\w.-]+\.(css|js|wasm)$/.exec(path);
      const type = match && types.get(match[1]);
      if (type) {
        try {
          return send(type, readFileSync(new URL(path.slice(1), root)));
        } catch {
          /* Missing asset. */
        }
      }
    }
    if (
      req.method === 'POST' &&
      req.headers.origin === 'http://' + address &&
      path.startsWith(entry + '/')
    ) {
      const stage = path.slice(entry.length + 1);
      if (stage === 'opened') results.length = 0;
      if (stage === 'failed-' + stages[results.length]) {
        console.error(stage);
        results.length = 0;
        return send('text/plain', 'ok');
      }
      if (stage === stages[results.length]) {
        results.push(stage);
        console.log(stage);
        send('text/plain', 'ok');
        if (host && stage === 'passed') server.close();
        return;
      }
    }
  }
  res.writeHead(404).end();
});

const ip = host ?? '127.0.0.1';
await new Promise<void>((resolve, reject) =>
  server.once('error', reject).listen(0, ip, resolve)
);
const socket = server.address();
assert(socket && typeof socket !== 'string');
const address = ip + ':' + socket.port;
const url = 'http://' + address + entry;
if (host) {
  console.log(
    'Open on a phone connected to the same network. Expires in 15 minutes.\n' +
      url
  );
  setTimeout(() => {
    console.error('Phone check expired before completion.');
    process.exitCode = 1;
    server.close();
  }, 15 * 60_000).unref();
} else {
  try {
    for (const route of [
      '/',
      '/gallery.html',
      '/api/answer-ui',
      '/.env',
      '/assets/unknown.js',
    ])
      assert.equal((await fetch(new URL(route, url))).status, 404);
    for (const browserType of [webkit, chromium]) {
      const browser = await browserType.launch();
      try {
        results.length = 0;
        const page = await browser.newPage({
          viewport: { width: 375, height: 812 },
          isMobile: true,
          hasTouch: true,
        });
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto(url);
        const status = page.locator('#phone-status');
        for (const name of ['Angular', 'React']) {
          await status
            .filter({ hasText: name + ' · Tap' })
            .or(status.filter({ hasText: 'Stopped' }))
            .waitFor();
          assert.match(await status.innerText(), /Tap Tuesday/);
          const row = page
            .locator('#' + name.toLowerCase())
            .getByRole('button', { name: 'Tuesday' });
          if (name === 'React') {
            await Promise.all([
              page.waitForResponse(url + '/passed'),
              row.tap(),
            ]);
          } else await row.tap();
        }
        await status.filter({ hasText: 'Passed' }).waitFor();
        assert.deepEqual(results, stages);
        assert.deepEqual(errors, []);
        console.log(browserType.name(), 'touch emulation passed');
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
}
