/**
 * `nx run answer-ui:verify-install`.
 * Install the packed libraries into new React and Angular apps outside the
 * workspace: one with a chat and nothing else, which shows Answer UI by
 * default, one that registers it, and one that uses other formats or turns it
 * off. Use each from its own development server, then build it with its tool's
 * defaults, serve the build under a path with a strict Content Security
 * Policy, and use that in a browser.
 *
 * --previous <version>  Also build the first app with this published
 *                       Threadplane version, from before Answer UI was on by
 *                       default, and upgrade it.
 * --registry <version>  Install from npm instead of from this checkout. Use
 *                       --registry-ui when Answer UI has its own version.
 * --guide-only          Run just the two apps copied from the installed README
 *                       (added after the published 0.5.0-rc.6).
 * --keep                Leave the temporary folder in place.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import { createServer as listenOn } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, extname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import {
  chromium,
  type Browser,
  type FrameLocator,
  type Page,
} from 'playwright';

const { values: flags } = parseArgs({
  options: {
    previous: { type: 'string' },
    registry: { type: 'string' },
    'registry-ui': { type: 'string' },
    'guide-only': { type: 'boolean', default: false },
    keep: { type: 'boolean', default: false },
  },
});
const root = resolve(import.meta.dirname, '../..');
const sources = resolve(import.meta.dirname, 'install');
const base = '/demos/answers/';
const ui = '@threadplane/answer-ui';
const registry = 'https://registry.npmjs.org/';

type Framework = 'react' | 'angular';
/** The app's own part, `install/<framework>/chat.<kind>`. */
type Kind = 'plain' | 'registered' | 'formats';
/** Package name to what package.json asks for: a tarball or a version. */
type Specs = Record<string, string>;
/** What was packed from this checkout. Empty when everything comes from npm. */
let packed: Specs = {};

const frameworks = {
  react: {
    // Only what the guide asks for: the A2UI package is an optional peer.
    chat: ['core', 'content', 'react'],
    formats: ['core', 'content', 'react', 'a2ui'],
    dependencies: { react: '^19.2.4', 'react-dom': '^19.2.4' },
    devDependencies: {
      '@types/node': '^24.0.0',
      '@types/react': '^19.2.0',
      '@types/react-dom': '^19.2.0',
      '@vitejs/plugin-react': '^6.0.0',
      typescript: '~5.9.2',
      vite: '^8.0.0',
    },
    config: ['index.html', 'vite.config.ts', 'tsconfig.json'],
    main: 'main.tsx',
    extension: '.tsx',
    dist: 'dist',
    serve: ['vite', '--host', '127.0.0.1', '--strictPort', '--port'],
    // React needs no <base>, so the policy can forbid it.
    baseUri: "'none'",
    entries: [
      '',
      '/effects',
      '/messages',
      '/compiler',
      '/react',
      '/react/chat',
    ],
  },
  angular: {
    chat: ['core', 'content', 'angular', 'a2ui', 'telemetry'],
    formats: ['core', 'content', 'angular', 'a2ui', 'telemetry'],
    dependencies: {
      '@angular/common': '^21.2.0',
      '@angular/compiler': '^21.2.0',
      '@angular/core': '^21.2.0',
      '@angular/forms': '^21.2.0',
      '@angular/platform-browser': '^21.2.0',
      '@angular/router': '^21.2.0',
      rxjs: '~7.8.0',
      tslib: '^2.3.0',
    },
    devDependencies: {
      '@angular/build': '^21.2.0',
      '@angular/cli': '^21.2.0',
      '@angular/compiler-cli': '^21.2.0',
      typescript: '~5.9.2',
    },
    config: [
      'angular.json',
      'tsconfig.json',
      'tsconfig.app.json',
      'src/index.html',
    ],
    main: 'main.ts',
    extension: '.ts',
    dist: 'dist/app/browser',
    serve: ['ng', 'serve', '--host', '127.0.0.1', '--port'],
    // Angular resolves its lazy chunks through <base href>.
    baseUri: "'self'",
    entries: [
      '',
      '/effects',
      '/messages',
      '/compiler',
      '/angular',
      '/angular/chat',
    ],
  },
} as const;

// ---------------------------------------------------------------- results

/** Several faults of one check, printed one by one. */
class Faults extends Error {
  constructor(readonly lines: readonly string[]) {
    super(lines.join('\n'));
  }
}
/** The failed step is counted already. */
class Stopped extends Error {}
const none = (lines: readonly string[]) => {
  if (lines.length) throw new Faults(lines);
};

const totals = { ok: 0, failed: 0 };
const started = performance.now();
const clock = () => ((performance.now() - started) / 1000).toFixed(0) + 's';
const say = (lane: string, text: string) =>
  console.log(`[${clock().padStart(4)}] ${lane.padEnd(7)} ${text}`);

async function check(lane: string, name: string, run: () => unknown) {
  let faults: readonly string[] = [];
  let detail: unknown;
  try {
    detail = await run();
  } catch (error) {
    faults =
      error instanceof Faults
        ? error.lines
        : [error instanceof Error ? error.message : String(error)];
  }
  const result = faults.length ? 'failed' : 'ok';
  totals[result]++;
  say(
    lane,
    (faults.length ? 'FAILED' : 'ok').padEnd(7) +
      name +
      (typeof detail === 'string' ? ': ' + detail : '')
  );
  for (const fault of faults)
    console.log(fault.slice(0, 1500).replace(/^/gm, '         | '));
}

// -------------------------------------------------------------- processes

const running = new Set<number>();
/** Stop only the process groups started below, each by its own number. */
function stopAll() {
  for (const pid of running)
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      // It has already ended.
    }
}

let clean: NodeJS.ProcessEnv = {};
async function run(cwd: string, file: string, args: string[]) {
  return await new Promise<string>((done, fail) => {
    const child = spawn(file, args, {
      cwd,
      env: clean,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const { pid } = child;
    if (pid) running.add(pid);
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    const timeout = 300_000;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (pid) process.kill(-pid, 'SIGTERM');
    }, timeout);
    const ended = () => {
      clearTimeout(timer);
      if (pid) running.delete(pid);
    };
    child.on('error', (error) => {
      ended();
      fail(error);
    });
    child.on('close', (code, signal) => {
      ended();
      if (code === 0 && !timedOut) return done(output);
      const reason = timedOut
        ? `timed out after ${timeout / 1000}s`
        : `ended with ${signal ?? code}`;
      const command = [basename(file), ...args].join(' ');
      fail(Error(`${command} ${reason}\n${output.slice(-4000)}`));
    });
  });
}

/** Start an app's own development server, use it, and stop it. */
async function develop(
  app: string,
  framework: Framework,
  use: (origin: string) => Promise<void>
) {
  const port = await new Promise<number>((done) => {
    const free = listenOn().listen(0, '127.0.0.1', () => {
      const address = free.address();
      free.close(() =>
        done(address && typeof address === 'object' ? address.port : 0)
      );
    });
  });
  const origin = 'http://127.0.0.1:' + port;
  const ended = run(app, 'npx', [
    '--no-install',
    ...frameworks[framework].serve,
    String(port),
  ]).then(
    (output) => output,
    (error: Error) => error.message
  );
  const [pid] = [...running].slice(-1);
  let output: string | undefined;
  void ended.then((text) => (output = text));
  try {
    for (let tries = 0; ; tries++) {
      if (await fetch(origin).then((r) => r.ok, () => false)) break;
      if (output !== undefined) throw Error(output);
      assert.ok(tries < 240, 'The development server did not start');
      await new Promise((done) => setTimeout(done, 500));
    }
    await use(origin);
  } finally {
    if (running.has(pid)) process.kill(-pid, 'SIGTERM');
    await ended;
  }
}

// ------------------------------------------------------------------- apps

const pick = (projects: readonly string[], specs: Specs, answers = false) =>
  Object.fromEntries(
    [
      ...projects.map((name) => '@threadplane/' + name),
      ...(answers ? [ui] : []),
    ].map((name) => [name, specs[name]])
  );

/** npm must use these packages for the peers between them as well. */
async function install(app: string, framework: Framework, wanted: Specs) {
  const { dependencies, devDependencies } = frameworks[framework];
  await writeFile(
    join(app, 'package.json'),
    JSON.stringify(
      {
        name: 'outside-' + framework + '-app',
        private: true,
        version: '0.0.0',
        type: 'module',
        dependencies: { ...dependencies, ...wanted },
        devDependencies,
        overrides: Object.fromEntries([
          // npm also looks up an optional peer that two packages name and
          // nobody installs. Before a release its version is not on npm.
          ...Object.entries(packed).filter(
            ([name]) =>
              !(name in wanted) &&
              Object.values(wanted).some((spec) => spec.startsWith('file:'))
          ),
          ...Object.keys(wanted)
            // Only the app depends on @threadplane/angular. Overriding it
            // too makes npm 11.6 reject telemetry's matching Angular peer.
            .filter((name) => name !== ui && name !== '@threadplane/angular')
            .map((name) => [name, '$' + name]),
        ]),
      },
      null,
      2
    )
  );
  // Install scripts stay off, as in the other package checks here: the
  // Angular package's own script reports who installed it.
  await run(app, 'npm', [
    'install',
    ...(Object.keys(packed).length ? ['--prefer-offline'] : []),
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
  ]);
}

async function createApp(
  folder: string,
  framework: Framework,
  kind: Kind | 'guide'
) {
  const { config, main, extension } = frameworks[framework];
  const app = join(folder, framework + '-' + kind);
  const copy = (from: string, to: string) =>
    cp(join(sources, from), join(app, to));
  for (const file of config)
    await copy(join(framework, basename(file)), file);
  if (kind === 'guide') return app;
  await copy(join(framework, main), join('src', main));
  await copy(
    join(framework, `chat.${kind}${extension}`),
    'src/chat' + extension
  );
  await copy('messages.ts', 'src/messages.ts');
  return app;
}

const inside = (folder: string, path: string) =>
  path === folder || path.startsWith(folder + sep);

/**
 * Every Threadplane package is the one asked for, or the Answer UI that chat
 * brings, unpacked in this app.
 */
async function assertInstalled(app: string, wanted: Specs) {
  for (const name of Object.keys(wanted)) {
    const { dependencies } = JSON.parse(
      await readFile(join(app, 'node_modules', name, 'package.json'), 'utf8')
    );
    const version = dependencies?.[ui];
    if (version)
      wanted = {
        [ui]: wanted[name].startsWith('file:') ? packed[ui] : version,
        ...wanted,
      };
  }
  const lock = JSON.parse(
    await readFile(join(app, 'package-lock.json'), 'utf8')
  );
  const entries = Object.entries(lock.packages) as [
    string,
    { link?: boolean; resolved?: string; integrity?: string; version?: string }
  ][];
  assert.deepEqual(
    entries.filter(([, entry]) => entry.link).map(([path]) => path),
    []
  );
  const threadplane = entries.filter(([path]) =>
    /node_modules\/@threadplane\/[^/]+$/.test(path)
  );
  assert.deepEqual(
    threadplane.map(([path]) => path).sort(),
    Object.keys(wanted)
      .map((name) => 'node_modules/' + name)
      .sort(),
    'Unexpected Threadplane packages'
  );
  for (const [path, entry] of threadplane) {
    const name = path.slice('node_modules/'.length);
    const spec = wanted[name];
    if (spec.startsWith('file:')) {
      const tarball = spec.slice('file:'.length);
      assert.equal(basename(entry.resolved ?? ''), basename(tarball), name);
      assert.equal(
        entry.integrity,
        'sha512-' +
          createHash('sha512').update(readFileSync(tarball)).digest('base64'),
        name + ' is not the packed tarball'
      );
    } else {
      assert.ok(
        entry.resolved?.startsWith(registry),
        name + ' ' + entry.resolved
      );
      assert.equal(entry.version, spec, name);
    }
    assert.ok(
      !lstatSync(join(app, path)).isSymbolicLink(),
      name + ' is a link'
    );
    assert.equal(realpathSync(join(app, path)), join(app, path), name);
  }
  return threadplane.length + ' packages, no links';
}

/** Build with the tool's own defaults. Only the deployed path is given. */
async function build(app: string, framework: Framework) {
  await rm(join(app, 'dist'), { recursive: true, force: true });
  if (framework === 'react') {
    const files = await run(app, 'npx', [
      '--no-install',
      'tsc',
      '--noEmit',
      '--listFiles',
    ]);
    const outside = files
      .split('\n')
      .filter(
        (line) => line.startsWith('/') && !inside(app, realpathSync(line))
      );
    assert.deepEqual(outside, [], 'Type-checked files from outside the app');
    await run(app, 'npx', ['--no-install', 'vite', 'build', '--base', base]);
    return;
  }
  await run(app, 'npx', [
    '--no-install',
    'ng',
    'build',
    '--base-href',
    base,
    '--stats-json',
  ]);
  const stats = JSON.parse(
    await readFile(join(app, 'dist/app/stats.json'), 'utf8')
  );
  const inputs = Object.keys(stats.inputs);
  assert.ok(
    inputs.some((path) => path.startsWith('node_modules/@threadplane/angular/'))
  );
  assert.deepEqual(
    inputs.filter((path) => path.startsWith('..') || path.startsWith('/')),
    [],
    'Bundled files from outside the app'
  );
}

// ----------------------------------------------------------------- server

interface Served {
  readonly path: string;
  readonly status: number;
  readonly type: string;
  /** What of Answer UI the response holds. A bundler gives it another name. */
  readonly part: Part | '';
}
type Part = 'host' | 'compiler' | 'worker' | 'engine';
const waiting = 'This interactive block has not run yet.';
/** Text that only this part has. */
const marks: Record<Part, string> = {
  // The chat's own code around a block. Not the text of a waiting block:
  // React has that card in the first download, to show it while this loads.
  host: 'data-reason',
  compiler: 'JSXOpeningElement',
  worker: 'Interactive blocks need WebAssembly',
  // The start of the engine, deflated, in base64.
  engine: '',
};
const partOf = (file: string, body: Buffer) =>
  extname(file) === '.js'
    ? (Object.keys(marks) as Part[]).find(
        (part) => marks[part] && body.includes(marks[part])
      ) ?? ''
    : '';
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.wasm': 'application/wasm',
};
const policy = (baseUri: string, workers: string, styles: string) =>
  [
    "default-src 'none'",
    // The samples only name what was refused. They allow nothing.
    "script-src 'self' 'wasm-unsafe-eval' 'report-sample'",
    `worker-src ${workers}`,
    `style-src 'self' ${styles} 'report-sample'`,
    "connect-src 'self'",
    `base-uri ${baseUri}`,
    "form-action 'none'",
    // The build is also opened in a frame of the same site.
    "frame-ancestors 'self'",
  ].join('; ');

/**
 * Serve one build at its deployed path. The path answers with the page with
 * and without the last slash, and never redirects, as a rewrite does.
 */
async function serve(
  folder: string,
  baseUri: string,
  { workers = "'self' blob:", inlineStyles = false } = {}
) {
  const requests: Served[] = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname === '/host') {
      response.writeHead(200, {
        'content-type': types['.html'],
        'content-security-policy': "default-src 'none'; frame-src 'self'",
      });
      const src = (url.searchParams.get('src') ?? '').replace(
        /[&"<>]/g,
        (c) => `&#${c.charCodeAt(0)};`
      );
      response.end(
        `<!doctype html><title>Host page</title><iframe title="Demo" width="1000" height="800" src="${src}"></iframe>`
      );
      return;
    }
    const page = [base, base.slice(0, -1)].includes(url.pathname);
    const file = page
      ? 'index.html'
      : url.pathname.startsWith(base)
      ? url.pathname.slice(base.length)
      : '';
    const path = resolve(folder, file);
    let body: Buffer | undefined;
    if (file && inside(folder, path))
      body = await readFile(path).catch(() => undefined);
    const type = types[extname(path)] ?? 'application/octet-stream';
    requests.push({
      path: url.pathname,
      status: body ? 200 : 404,
      type: body ? type : '',
      part: body ? partOf(path, body) : '',
    });
    if (!body) {
      response.writeHead(404).end();
      return;
    }
    const nonce = randomBytes(16).toString('base64');
    response.writeHead(200, {
      'content-type': type,
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      'content-security-policy': policy(
        baseUri,
        workers,
        inlineStyles ? "'unsafe-inline'" : `'nonce-${nonce}'`
      ),
    });
    response.end(
      page ? body.toString().replaceAll('__CSP_NONCE__', nonce) : body
    );
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return {
    origin: 'http://127.0.0.1:' + address.port,
    requests,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
type Server = Awaited<ReturnType<typeof serve>>;

// ---------------------------------------------------------------- browser

interface Violation {
  readonly directive: string;
  readonly blocked: string;
  readonly sample: string;
}
interface Opened {
  readonly page: Page;
  readonly view: Page | FrameLocator;
  readonly errors: string[];
  readonly copied: string[];
  readonly violations: Violation[];
  readonly renderers: string[];
}

/**
 * Runs before the page's own scripts, in every frame. It is text because tsx
 * adds a helper to compiled functions that the page does not have.
 */
const probe = `
addEventListener('securitypolicyviolation', (event) =>
  reportViolation({
    directive: event.effectiveDirective,
    blocked: event.blockedURI,
    sample: event.sample.replace(/\\s+/g, ' '),
  })
);
// Read what the page copies without touching a real clipboard.
Object.defineProperty(navigator, 'clipboard', {
  value: { writeText: async (text) => reportCopy(text) },
});
// React names itself and its version to this hook when it starts.
Object.defineProperty(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', {
  value: {
    supportsFiber: true,
    renderers: new Map(),
    checkDCE() {},
    onCommitFiberRoot() {},
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    inject(renderer) {
      reportRenderer(renderer.rendererPackageName + ' ' + renderer.version);
      return 1;
    },
  },
});`;

/** Open one page of a build, directly or in a frame, and close it after use. */
async function visit(
  browser: Browser,
  server: Server,
  query: string,
  framed: boolean,
  use: (opened: Opened) => Promise<void>
) {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 900 },
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors: string[] = [];
    const copied: string[] = [];
    const violations: Violation[] = [];
    const renderers: string[] = [];
    page.on('pageerror', (error) => errors.push('uncaught ' + error.message));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      // The page reports its own with their directive, a worker only here.
      if (!/Content Security Policy/.test(message.text()))
        errors.push(message.text());
      else if (/^blob:|worker/.test(message.location().url))
        violations.push({
          directive: 'worker',
          blocked: message.text(),
          sample: '',
        });
    });
    await page.exposeFunction('reportCopy', (text: string) => {
      copied.push(text);
    });
    await page.exposeFunction('reportViolation', (violation: Violation) => {
      violations.push(violation);
    });
    await page.exposeFunction('reportRenderer', (name: string) => {
      renderers.push(name);
    });
    await page.addInitScript({ content: probe });
    server.requests.length = 0;
    const path = (framed ? base.slice(0, -1) : base) + '?' + query;
    await page.goto(
      server.origin + (framed ? '/host?src=' + encodeURIComponent(path) : path)
    );
    const view = framed ? page.frameLocator('iframe') : page;
    await use({ page, view, errors, copied, violations, renderers });
  } finally {
    await context.close();
  }
}

const first = 'A run of 40 copies costs $80 at $2 each.';
const last = 'Delivery is not included.';
const isEngine = (r: Served) =>
  (r.part && r.part !== 'host') ||
  r.path.endsWith('.wasm') ||
  r.path.includes('/runtime/');
const isAnswerUi = (r: Served) => r.part || isEngine(r);
const list = (requests: readonly Served[]) =>
  requests.map((r) => `${r.status} ${r.type} ${r.path}`).join('\n');

async function assertFramework(
  framework: Framework,
  app: string,
  { view, renderers }: Opened
) {
  const version = (name: string) =>
    JSON.parse(
      readFileSync(join(app, 'node_modules', name, 'package.json'), 'utf8')
    ).version;
  const angular = await view
    .locator('[ng-version]')
    .evaluateAll((all) => all.map((el) => el.getAttribute('ng-version')));
  if (framework === 'react') {
    assert.deepEqual(angular, []);
    assert.deepEqual(renderers, ['react-dom ' + version('react-dom')]);
    return renderers[0];
  }
  assert.deepEqual(renderers, []);
  assert.deepEqual(angular, [version('@angular/core')]);
  return 'Angular ' + angular[0];
}

type View = Page | FrameLocator;

async function ask(view: View) {
  const box = view.getByRole('textbox');
  await box.fill('How much is a run?');
  await box.press('Enter');
}

/** Use the control of a block, then read what it changed. */
async function useBlock(view: View) {
  const copies = view.getByRole('slider', { name: 'Copies' });
  await copies.waitFor();
  await view.getByText('$80', { exact: true }).waitFor();
  await copies.press('ArrowRight');
  await view.getByText('$100', { exact: true }).waitFor();
  assert.equal(await copies.inputValue(), '50');
}

/** A new reply runs by itself, as it arrives. */
async function converse(view: View) {
  await ask(view);
  await useBlock(view);
  await view.getByText(last).waitFor();
  assert.equal(await view.getByText(waiting).count(), 0, 'It asked');
}

/**
 * The block of a saved message waits for its button. `engine` lists what the
 * page has asked for of the engine so far.
 */
async function runSaved(
  page: Page,
  view: View,
  engine: () => string | Promise<string>
) {
  await view.getByText(first).waitFor();
  await view.getByText(last).waitFor();
  await view.getByText(waiting).waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(await view.getByRole('slider').count(), 0);
  assert.equal(await engine(), '', 'Loaded before anyone asked');
  assert.equal(page.workers().length, 0);
  await view.getByRole('button', { name: 'Run', exact: true }).press('Enter');
  await view.getByRole('slider', { name: 'Copies' }).waitFor();
  assert.equal(await view.getByText(waiting).count(), 0);
  assert.equal(await view.locator(':focus').count(), 1, 'Focus was lost');
  await useBlock(view);
  assert.ok(page.workers().length > 0, 'No worker is running');
  assert.notEqual(await engine(), '');
}

/** The answer with its block as ordinary code. */
async function readCode(page: Page, view: View) {
  await view.getByText(first).waitFor();
  await view.getByText(last).waitFor();
  assert.match(await view.locator('pre').innerText(), /function Answer\(\)/);
  await page.waitForLoadState('networkidle');
  assert.equal(await view.getByRole('slider').count(), 0);
  assert.equal(await view.getByText(waiting).count(), 0);
  assert.equal(page.workers().length, 0);
}

async function readFormats(page: Page, view: View) {
  await view.getByRole('heading', { name: 'Paper sizes' }).waitFor();
  await view.getByRole('heading', { name: 'Boarding at 09:40' }).waitFor();
  const guest = view.getByRole('textbox', { name: 'Guest name' });
  await guest.waitFor();
  assert.equal(await guest.inputValue(), 'Ada');
  await guest.fill('Grace');
  await view.getByText('Grace', { exact: true }).waitFor();
  assert.doesNotMatch(
    await view.locator('body').innerText(),
    /a2ui_JSON|"root"/
  );
  await page.waitForLoadState('networkidle');
  assert.equal(page.workers().length, 0);
}

/** Open one page of a development server. `parts` is what it has loaded. */
async function visitDevelopment(
  browser: Browser,
  url: string,
  use: (page: Page, parts: () => Promise<Part[]>) => Promise<void>
) {
  const page = await browser.newPage();
  page.setDefaultTimeout(60_000);
  const errors: string[] = [];
  const loaded: Promise<Part | ''>[] = [];
  page.on('pageerror', (error) => errors.push('uncaught ' + error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) =>
    loaded.push(
      response.body().then(
        (body) => partOf(new URL(response.url()).pathname, body),
        () => ''
      )
    )
  );
  try {
    await page.goto(url);
    await use(page, async () =>
      (await Promise.all(loaded)).filter((part) => part !== '')
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    throw new Faults([String(error), ...errors]);
  } finally {
    await page.close();
  }
}

// ------------------------------------------------------------------ lanes

/** Copy both chat walkthroughs from the installed package, including the reply. */
async function copyGuide(app: string, framework: Framework) {
  const { main, extension } = frameworks[framework];
  const guide = await readFile(
    join(app, 'node_modules', ui, 'README.md'),
    'utf8'
  );
  const snippet = (title: string) => {
    const text = guide.split('// ' + title + '\n')[1]?.split('\n```')[0];
    assert.ok(text, 'Missing README example: ' + title);
    return text;
  };
  const message = guide.split('````markdown\n')[1]?.split('````')[0];
  assert.ok(message, 'Missing README answer.md');
  await mkdir(join(app, 'public'));
  await writeFile(join(app, 'public/answer.md'), message);
  assert.match(
    await run(app, 'npx', [
      '--no-install',
      ui,
      'check-message',
      'public/answer.md',
    ]),
    /1 interactive/
  );

  const react = framework === 'react';
  const src = join(app, react ? 'src' : 'src/app');
  await mkdir(src, { recursive: true });
  const file = react ? 'App.tsx' : 'app.ts';
  await writeFile(join(src, 'scripted-reply.ts'), snippet('scripted-reply.ts'));
  await writeFile(join(src, file), snippet(file));
  await writeFile(
    join(src, 'observed' + extension),
    snippet(file + ' with events')
  );
  await writeFile(
    join(app, 'src', main),
    react
      ? `import { createRoot } from 'react-dom/client';
         import App from './App';
         import Observed from './observed';
         createRoot(document.getElementById('root')!).render(
           location.search === '?events' ? <Observed /> : <App />
         );`
      : `import { bootstrapApplication } from '@angular/platform-browser';
         import { App } from './app/app';
         import { App as Observed } from './app/observed';
         bootstrapApplication(location.search === '?events' ? Observed : App);`
  );
}

async function verifyGuide(
  browser: Browser,
  folder: string,
  framework: Framework,
  specs: Specs
) {
  const { chat, dist, baseUri } = frameworks[framework];
  const app = await createApp(folder, framework, 'guide');
  const wanted = pick(chat, specs, true);
  await install(app, framework, wanted);
  const detail = await assertInstalled(app, wanted);
  await copyGuide(app, framework);
  await build(app, framework);
  const site = await serve(join(app, dist), baseUri, {
    inlineStyles: framework === 'react',
  });
  try {
    for (const query of ['', 'events']) {
      await visit(browser, site, query, false, async ({ page, errors }) => {
        const events: string[] = [];
        page.on('console', (message) => {
          const event = /^Answer UI ([\w-]+) [\d.]+$/.exec(message.text());
          if (event) events.push(event[1]);
        });
        // The controls and the last line can appear before the final frame.
        const ready = () =>
          page.waitForEvent('console', (message) =>
            message.text().startsWith('Answer UI ready ')
          );
        if (!query) {
          // A dev server can serve the app shell for a missing Markdown file.
          await page.route(
            site.origin + base + 'answer.md',
            (route) =>
              route.fulfill({ contentType: 'text/html', body: '<html>' }),
            { times: 1 }
          );
          await ask(page);
          await page.getByText('Cannot load answer.md').waitFor();
          assert.equal(page.workers().length, 0);
          await ask(page);
        } else await Promise.all([ready(), ask(page)]);
        const copies = page.getByRole('slider', { name: 'Copies' });
        const rush = page.getByRole('checkbox', { name: 'Ready tomorrow' });
        const price = (value: number) =>
          page.getByText('$' + value, { exact: true }).waitFor();
        await price(60);
        await copies.press('ArrowRight');
        await price(70);
        assert.equal(await copies.inputValue(), '35');
        await rush.check();
        await price(88);
        await page.getByText('Order ten first').waitFor();
        if (query) {
          const attempt = ['start', 'first-frame', 'ready'];
          assert.deepEqual(events, attempt);
          const toggle = page.getByRole('checkbox', {
            name: 'Interactive answers',
          });
          const [worker] = page.workers();
          assert.ok(worker, 'Expected a worker for the visible block');
          await Promise.all([worker.waitForEvent('close'), toggle.uncheck()]);
          assert.equal(page.workers().length, 0);
          assert.match(
            await page.locator('pre').innerText(),
            /function Answer\(\)/
          );
          assert.equal(await copies.count(), 0);
          assert.equal(await rush.count(), 0);
          assert.deepEqual(events, [...attempt, 'disposed']);
          await Promise.all([ready(), toggle.check()]);
          await price(60);
          assert.equal(await copies.inputValue(), '30');
          assert.equal(await rush.isChecked(), false);
          await rush.check();
          await price(78);
          assert.deepEqual(events, [...attempt, 'disposed', ...attempt]);
        }
        const replies = site.requests.filter(
          (r) => r.path === base + 'answer.md'
        );
        assert.equal(replies.length, 1, 'An edit fetched another reply');
        assert.deepEqual(errors, []);
      });
    }
  } finally {
    await site.close();
  }
  return detail;
}

async function verify(
  browser: Browser,
  folder: string,
  framework: Framework,
  specs: Specs
) {
  const { chat, formats, dist, baseUri, entries } = frameworks[framework];
  const test = (name: string, body: () => unknown) =>
    check(framework, name, body);
  const violations: (Violation & { page: string })[] = [];
  /** Test one page of a build. It may report no error. */
  const show = (
    server: Server,
    name: string,
    query: string,
    use: (opened: Opened) => Promise<unknown>,
    framed = false
  ) =>
    test(name, async () => {
      let detail: unknown;
      await visit(browser, server, query, framed, async (opened) => {
        try {
          detail = await use(opened);
          assert.deepEqual(opened.errors, []);
        } finally {
          violations.push(
            ...opened.violations.map((v) => ({ ...v, page: name }))
          );
        }
      });
      return detail;
    });
  /** Check one step the next ones need. Its failure ends this app's part. */
  const step = async (name: string, body: () => Promise<unknown>) => {
    let passed = false;
    await test(name, async () => {
      const detail = await body();
      passed = true;
      return detail;
    });
    if (!passed) throw new Stopped(framework + ' stopped at: ' + name);
  };
  const engineOf = (server: Server) => () =>
    list(server.requests.filter(isEngine));
  const nothingOf = (server: Server) =>
    assert.equal(list(server.requests.filter(isAnswerUi)), '');
  /** The page used each part once, from the build or from the copied files. */
  const assertParts = (server: Server, copied: boolean) => {
    assert.equal(list(server.requests.filter((r) => r.status !== 200)), '');
    // Each was found, so its absence elsewhere proves something.
    for (const part of Object.keys(marks) as Part[]) {
      const found = server.requests.filter((r) => r.part === part);
      assert.equal(found.length, 1, part + '\n' + list(server.requests));
      assert.match(found[0].type, /^text\/javascript/);
      if (part === 'worker' || part === 'engine')
        assert.equal(
          found[0].path.startsWith(base + 'runtime/'),
          copied,
          found[0].path
        );
    }
  };
  /** The same build after a deployment that lost the engine and the worker. */
  const withoutRuntime = async (app: string) => {
    const missing = app + '-missing';
    await cp(join(app, dist), missing, { recursive: true });
    await rm(join(missing, 'runtime'), { recursive: true, force: true });
    for (const file of await readdir(missing, { recursive: true }))
      if (
        extname(file) === '.js' &&
        /worker|engine/.test(partOf(file, await readFile(join(missing, file))))
      )
        await rm(join(missing, file));
    return missing;
  };
  const showMissing = (server: Server, name: string, query: string) =>
    test(name, () =>
      visit(browser, server, query, false, async ({ view, errors }) => {
        await view.getByText(first).waitFor();
        const run = view.getByRole('button', { name: 'Run', exact: true });
        const notice = view.getByText('Part of this page did not load.');
        await run.or(notice).waitFor();
        if (await run.count()) await run.click();
        await notice.waitFor();
        await view.getByRole('button', { name: 'Reload page' }).waitFor();
        await view.getByText(last).waitFor();
        assert.ok(
          server.requests.some((r) => r.status === 404),
          'Nothing was missing'
        );
        assert.deepEqual(
          errors.filter((text) => !/404/.test(text)),
          []
        );
      })
    );
  /** A policy that names no worker made from text. */
  const showStrict = (server: Server, name: string, query: string) =>
    // The browser says once what it refused, so this is not collected.
    test(name, () =>
      visit(
        browser,
        server,
        query,
        false,
        async ({ page, view, errors, violations: refused }) => {
          await converse(view);
          assert.ok(page.workers().length > 0, 'No worker is running');
          assert.deepEqual(errors, []);
          assert.deepEqual(
            refused
              .filter((v) => v.blocked !== 'eval')
              .map((v) => `${v.directive} ${v.blocked}`),
            ['worker-src blob']
          );
        }
      )
    );

  // An app with a chat and nothing else.
  const plain = await createApp(folder, framework, 'plain');
  const wanted = pick(chat, specs);
  const { previous } = flags;
  if (previous) {
    const published = pick(
      chat,
      Object.fromEntries(Object.keys(specs).map((name) => [name, previous]))
    );
    await step(`install and build a chat with ${previous}`, async () => {
      await install(plain, framework, published);
      const detail = await assertInstalled(plain, published);
      await build(plain, framework);
      return detail;
    });
    const before = await serve(join(plain, dist), baseUri);
    try {
      // What a page of that version does is not this checkout's fault.
      for (const [what, query] of [
        ['a saved', 'show=saved'],
        ['a new', ''],
      ])
        await test(`${what} answer shows its code on ${previous}`, () =>
          visit(browser, before, query, false, async ({ page, view }) => {
            if (!query) await ask(view);
            await readCode(page, view);
          }));
    } finally {
      await before.close();
    }
  }
  await step(
    (previous ? 'upgrade' : 'install') + ' an app with a chat and nothing else',
    async () => {
      await install(plain, framework, wanted);
      return await assertInstalled(plain, wanted);
    }
  );
  marks.engine = (
    /"[^"]+"/.exec(
      await readFile(
        join(plain, 'node_modules', ui, 'chunks/engine.js'),
        'utf8'
      )
    )?.[0] ?? ''
  ).slice(1, 200);
  assert.ok(marks.engine);
  await test('default, development: a new block runs, a saved one asks first', () =>
    develop(plain, framework, async (origin) => {
      await visitDevelopment(browser, origin, async (page, parts) => {
        await converse(page);
        assert.ok(page.workers().length > 0, 'No worker is running');
        assert.deepEqual(
          [...new Set(await parts())].sort(),
          Object.keys(marks).sort()
        );
      });
      await visitDevelopment(
        browser,
        origin + '/?show=saved',
        (page, parts) =>
          runSaved(page, page, async () =>
            (await parts()).filter((part) => part !== 'host').join()
          )
      );
    }));
  await step('default: type-check and build with the default settings', () =>
    build(plain, framework)
  );
  // Angular gives the blocks its own nonce. A React app that wants a policy
  // without inline styles has one step to do, which the registered app does.
  const inlineStyles = framework === 'react';
  const site = await serve(join(plain, dist), baseUri, { inlineStyles });
  try {
    for (const framed of [false, true])
      await show(
        site,
        `default: a new block runs by itself, ${
          framed ? 'in a frame without a trailing slash' : 'opened directly'
        }`,
        '',
        async (opened) => {
          const { page, view, copied } = opened;
          await converse(view);
          await view.getByRole('button', { name: /^Copy/ }).last().click();
          assert.equal(copied.length, 1, 'Copy did not copy');
          assert.ok(
            copied[0].includes(first) && copied[0].includes(last),
            copied[0]
          );
          assert.doesNotMatch(copied[0], /answer-ui|useState|<stack>|```/);
          assertParts(site, false);
          assert.ok(page.workers().length > 0, 'No worker is running');
          return await assertFramework(framework, plain, opened);
        },
        framed
      );
    await show(
      site,
      'default: a saved block loads no engine and runs when asked',
      'show=saved',
      async ({ page, view }) => {
        await runSaved(page, view, engineOf(site));
        assertParts(site, false);
      }
    );
    await show(
      site,
      'default: a Markdown conversation loads nothing of Answer UI',
      'show=markdown',
      async ({ page, view }) => {
        await view.getByRole('heading', { name: 'Paper sizes' }).waitFor();
        await page.waitForLoadState('networkidle');
        nothingOf(site);
        assert.equal(page.workers().length, 0);
        return site.requests.length + ' requests in all';
      }
    );
    await show(
      site,
      'the chat has its colors in the default production build',
      'show=saved',
      async ({ view }) => {
        const colors = await view
          .getByText('Show me saved', { exact: true })
          .evaluate((text) => {
            const behind = [];
            let el: Element | null = text;
            for (let up = 0; el && up < 4; up++, el = el.parentElement)
              behind.push(getComputedStyle(el).backgroundColor);
            return behind;
          });
        none(
          colors.some((color) => color !== 'rgba(0, 0, 0, 0)')
            ? []
            : ["no color behind the person's own message"]
        );
      }
    );
  } finally {
    await site.close();
  }
  const strict = await serve(join(plain, dist), baseUri, {
    workers: "'self'",
    inlineStyles,
  });
  try {
    await showStrict(strict, 'default: a new block runs without blob workers', '');
  } finally {
    await strict.close();
  }
  const broken = await serve(await withoutRuntime(plain), baseUri, {
    inlineStyles,
  });
  try {
    await showMissing(
      broken,
      'default: without the engine files the message stays readable, with a notice',
      'show=saved'
    );
  } finally {
    await broken.close();
  }

  // An app that registers Answer UI and says itself what runs. `staged` is
  // the way out: it names the engine files it serves.
  const app = await createApp(folder, framework, 'registered');
  await step('install an app that registers Answer UI', async () => {
    const direct = pick(chat, specs, true);
    await install(app, framework, direct);
    return await assertInstalled(app, direct);
  });
  await test('every entry loads in plain Node', async () => {
    const failures: string[] = [];
    for (const entry of entries)
      await run(app, process.execPath, [
        '--input-type=module',
        '-e',
        // Angular's libraries are linked at build time or by its compiler.
        (framework === 'angular' ? "await import('@angular/compiler');" : '') +
          `await import('${ui + entry}')`,
      ]).catch((error) =>
        failures.push(entry + ' ' + /^.*Error.*$/m.exec(error.message)?.[0])
      );
    assert.equal(failures.join('\n'), '');
    return entries.length + ' entries';
  });
  await test('registered, development: a new block runs', () =>
    develop(app, framework, (origin) =>
      visitDevelopment(browser, origin, (page) => converse(page))
    ));
  await step('registered: type-check and build with the default settings', () =>
    build(app, framework)
  );
  // Copied beside the finished build, so nothing before could use it.
  await step('copy the runtime with answer-ui assets', async () => {
    await run(app, 'npx', [
      '--no-install',
      'answer-ui',
      'assets',
      join(dist, 'runtime'),
    ]);
  });
  const own = await serve(join(app, dist), baseUri);
  try {
    for (const [mode, framed] of [
      ['bundled', false],
      ['staged', false],
      ['staged', true],
    ] as const)
      await show(
        own,
        `registered: a new block runs with the ${mode} runtime` +
          (framed ? ', in a frame without a trailing slash' : ''),
        'runtime=' + mode,
        async ({ view }) => {
          await converse(view);
          assertParts(own, mode === 'staged');
        },
        framed
      );
    await show(
      own,
      'registered: a saved block that `accepts` takes runs at once',
      'show=saved',
      async ({ view }) => {
        await useBlock(view);
        assert.equal(await view.getByText(waiting).count(), 0);
      }
    );
    await show(
      own,
      'registered: a block that `accepts` refuses is code and loads nothing',
      'accepts=none',
      async ({ page, view }) => {
        await ask(view);
        await readCode(page, view);
        nothingOf(own);
      }
    );
    await show(
      own,
      'registered: without `accepts` a new block runs',
      'accepts=unset&runtime=staged',
      async ({ view }) => {
        await converse(view);
        assertParts(own, true);
      }
    );
    await show(
      own,
      'registered: without `accepts` a saved block loads no engine and runs when asked',
      'show=saved&accepts=unset&runtime=staged',
      async ({ page, view }) => {
        await runSaved(page, view, engineOf(own));
        assertParts(own, true);
      }
    );
  } finally {
    await own.close();
  }
  const ownStrict = await serve(join(app, dist), baseUri, {
    workers: "'self'",
  });
  try {
    await showStrict(
      ownStrict,
      'registered: a new block runs without blob workers, staged runtime',
      'runtime=staged'
    );
  } finally {
    await ownStrict.close();
  }
  const ownBroken = await serve(await withoutRuntime(app), baseUri);
  try {
    for (const mode of ['bundled', 'staged'])
      await showMissing(
        ownBroken,
        `registered: without the ${mode} engine files the message stays readable, with a notice`,
        'show=saved&runtime=' + mode
      );
  } finally {
    await ownBroken.close();
  }

  // An app that uses the other formats, with Answer UI on and off.
  const other = await createApp(folder, framework, 'formats');
  await step('install an app that uses other formats', async () => {
    const without = pick(formats, specs);
    await install(other, framework, without);
    return await assertInstalled(other, without);
  });
  await test('answerUi false, development: a new and a saved block are code and load nothing', () =>
    develop(other, framework, async (origin) => {
      for (const query of ['?answers=off', '?answers=off&show=saved'])
        await visitDevelopment(
          browser,
          origin + '/' + query,
          async (page, parts) => {
            if (!query.includes('show')) await ask(page);
            await readCode(page, page);
            assert.deepEqual(await parts(), []);
          }
        );
    }));
  await step('other formats: type-check and build with the default settings', () =>
    build(other, framework)
  );
  const mixed = await serve(join(other, dist), baseUri, { inlineStyles });
  try {
    for (const [name, query] of [
      ['Markdown, A2UI and JSON Render work', ''],
      ['answerUi false: Markdown, A2UI and JSON Render work', '&answers=off'],
    ])
      await show(mixed, name, 'show=formats' + query, async (opened) => {
        await readFormats(opened.page, opened.view);
        nothingOf(mixed);
      });
    await show(
      mixed,
      'other formats leave a new block running by itself',
      '',
      async ({ view }) => {
        await converse(view);
        assertParts(mixed, false);
      }
    );
    await show(
      mixed,
      'other formats leave a saved block asking first',
      'show=saved',
      ({ page, view }) => runSaved(page, view, engineOf(mixed))
    );
    for (const [what, query] of [
      ['a saved', 'show=saved&'],
      ['a new', ''],
    ])
      await show(
        mixed,
        `answerUi false: ${what} block is code and loads nothing`,
        query + 'answers=off',
        async ({ page, view }) => {
          if (!query) await ask(view);
          await readCode(page, view);
          nothingOf(mixed);
        }
      );
  } finally {
    await mixed.close();
  }

  const blocked = (matches: (violation: Violation) => boolean) => {
    const pages = new Map<string, Set<string>>();
    for (const violation of violations.filter(matches)) {
      const { directive, blocked, sample, page } = violation;
      const what = `${directive} ${blocked} "${sample}"`;
      pages.set(what, (pages.get(what) ?? new Set()).add(page));
    }
    none([...pages].map(([what, on]) => `${what} on ${on.size} kinds of page`));
  };
  const isEval = (v: Violation) =>
    v.directive.startsWith('script-src') && v.blocked === 'eval';
  const isStyle = (v: Violation) => v.directive.startsWith('style-src');
  await test('the policy blocked no script, worker, connection or file', () =>
    blocked((v) => !isStyle(v) && !isEval(v)));
  // Zod, which chat uses too, tries an empty function once to learn whether it
  // may compile. It goes on without, and only a policy that reports shows it.
  await test('nothing but one empty probe asked for eval', () =>
    blocked((v) => isEval(v) && v.sample !== '(function anonymous( ) { })'));
  await test('the policy blocked no style', () => blocked(isStyle));
}

// ------------------------------------------------------------------- main

const folder = await realpath(
  await mkdtemp(join(tmpdir(), 'answer-ui-install-'))
);
let browser: Browser | undefined;
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    stopAll();
    // Retried, since a stopped npm may still be writing here.
    if (!flags.keep)
      rmSync(folder, { recursive: true, force: true, maxRetries: 20 });
    process.exit(130);
  });
try {
  // Someone else's computer has none of this one's npm settings or tokens.
  await writeFile(join(folder, 'npmrc'), '');
  clean = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) =>
          !/^(npm_|nx_|node_path$|node_options$|init_cwd$|tsx_)/i.test(name)
      )
    ),
    npm_config_userconfig: join(folder, 'npmrc'),
    npm_config_registry: registry,
    npm_config_update_notifier: 'false',
    NG_CLI_ANALYTICS: 'false',
    DO_NOT_TRACK: '1',
    CI: '1',
  };
  let specs: Specs;
  const projects = ['core', 'content', 'react', 'angular', 'a2ui', 'telemetry'];
  if (flags.registry) {
    const version = flags.registry;
    specs = Object.fromEntries(
      projects.map((name) => ['@threadplane/' + name, version])
    );
    specs[ui] = flags['registry-ui'] ?? version;
  } else {
    // Loaded by path so that this untyped script stays out of the type check.
    const helpers = join(root, 'scripts/react-parity/verify-packages.mjs');
    const { packLocalArtifacts } = await import(helpers);
    // Answer UI comes with the chats that depend on it.
    specs = packed = packLocalArtifacts(root, folder, projects);
  }
  say(
    'both',
    'packages: ' +
      Object.values(specs)
        .map((spec) => basename(spec))
        .join(', ')
  );
  // The first published Answer UI predates these examples. Its original
  // registry checks still run. Local tarballs always exercise the guide.
  const hasGuide = specs[ui] !== '0.5.0-rc.6';
  if (!hasGuide && flags['guide-only'])
    throw Error('The published 0.5.0-rc.6 README has no event walkthrough.');
  const chrome = (browser = await chromium.launch());
  // One heavy job at a time in each, so never more than two on the computer.
  const ends = await Promise.allSettled(
    (['react', 'angular'] as const).map(async (name) => {
      if (hasGuide)
        await check(
          name,
          'README: play the recording, edit, observe, disable and recover',
          () => verifyGuide(chrome, folder, name, specs)
        );
      if (!flags['guide-only']) await verify(chrome, folder, name, specs);
    })
  );
  for (const end of ends)
    if (end.status === 'rejected') {
      if (!(end.reason instanceof Stopped)) totals.failed++;
      console.error(
        end.reason instanceof Stopped ? end.reason.message : end.reason
      );
    }
  say('both', `${totals.ok} passed, ${totals.failed} failed`);
  if (totals.failed) process.exitCode = 1;
} finally {
  await browser?.close();
  stopAll();
  if (flags.keep) console.log('Kept', folder);
  else await rm(folder, { recursive: true, force: true });
}
