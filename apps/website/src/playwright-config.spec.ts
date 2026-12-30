import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getCockpitFrontends } from '@threadplane/cockpit-registry';
import {
  createWebsitePlaywrightConfig,
  createPrebuiltWebsitePlaywrightConfig,
  createPublicCopyPlaywrightConfig,
} from '../playwright.config';

it.each(['built', 'bfcache'] as const)('serves only the finished local Website for %s', (suite) => {
  expect(() => createPrebuiltWebsitePlaywrightConfig(suite, {
    BASE_URL: 'https://example.test',
  })).toThrow(/BASE_URL/);
  const config = createPrebuiltWebsitePlaywrightConfig(suite, {
    WEBSITE_E2E_PORT: '9999',
    PLAYWRIGHT_REUSE_EXISTING_SERVER: 'true',
    VERCEL_AUTOMATION_BYPASS_SECRET: 'unused',
    WEBSITE_METRICS_PHASE: suite,
  });
  expect(config.use).toEqual({ baseURL: 'http://127.0.0.1:4308', trace: 'off', video: 'off' });
  expect(config.reporter).toContainEqual(['./e2e/reporters/website-cost.ts']);
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers[0]).toMatchObject({
    cwd: '../../dist/apps/website',
    url: 'http://127.0.0.1:4308/',
    reuseExistingServer: false,
    env: { GROWTH_FORM_POLICY: 'growth_v1', NEXT_PUBLIC_COCKPIT_RUNTIME_BASE_URL: '' },
  });
  expect(servers[0]?.command).toContain('test -s .next/BUILD_ID && test -d content && exec npx next start');
  expect(servers[0]?.command).not.toContain('build website');
  if (suite === 'built') {
    expect(config.workers).toBe(2);
    expect(servers).toHaveLength(1);
    expect(config.testMatch).toEqual([
      '**/blog-*.spec.ts',
      '**/docs-framework.spec.ts',
      '**/home-{hero,capabilities,airport,architecture,no-runtime,editorial,stage,bundle}.spec.ts',
    ]);
    expect('blog.spec.ts layout').not.toMatch(config.grep as RegExp);
    expect('blog-concepts.spec.ts no JS @built').toMatch(config.grep as RegExp);
    expect('home-bundle.spec.ts fonts').toMatch(config.grep as RegExp);
  } else {
    expect(config.testMatch).toBe('**/custom-runtime-bfcache.spec.ts');
    expect(servers.slice(1).map(server => server.url)).toEqual([
      'http://localhost:4300', 'http://127.0.0.1:4399/health',
    ]);
    expect(servers[1]?.command).toContain('build cockpit-langgraph-streaming-angular --configuration=cockpit');
    expect(config.projects?.[0]?.use?.launchOptions).toEqual({
      channel: 'chromium',
      ignoreDefaultArgs: ['--disable-back-forward-cache'],
      args: ['--enable-features=BackForwardCache', expect.stringContaining('--host-resolver-rules=')],
    });
  }
});

it('runs the complete public copy spec against only a fresh production Website', () => {
  const config = createPublicCopyPlaywrightConfig({
    CI: 'true',
    WEBSITE_E2E_PORT: '4390',
  });
  expect(config.testDir).toBe('./e2e');
  expect(config.testMatch).toBe('**/public-copy.spec.ts');
  expect(config.testIgnore).not.toContain('**/public-copy.spec.ts');
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers).toHaveLength(1);
  expect(servers[0]).toMatchObject({
    url: 'http://127.0.0.1:4390',
    reuseExistingServer: false,
    timeout: 300_000,
  });
  expect(servers[0]?.command).toContain(
    'nx build website --configuration=production --skip-nx-cache'
  );
  expect(servers[0]?.command).toContain(
    'ln -sfn ../../../apps/website/content dist/apps/website/content'
  );
  expect(servers[0]?.command).toContain(
    'nx serve website --configuration=production --port=4390 --excludeTaskDependencies'
  );
  expect(servers[0]?.env).toEqual({ GROWTH_FORM_POLICY: 'growth_v1' });
  expect(config.retries).toBe(2);
});

it('keeps the public copy target independent of runtime preparation and other E2E modes', () => {
  const config = createPublicCopyPlaywrightConfig({
    BASE_URL: 'https://example.test',
    PRODUCTION_SMOKE: 'true',
    CUSTOM_RUNTIME_BFCACHE: 'true',
    WEBSITE_E2E_REACT_TOPIC: 'chat-a2ui',
    PLAYWRIGHT_REUSE_EXISTING_SERVER: 'true',
  });
  expect(config.testMatch).toBe('**/public-copy.spec.ts');
  expect(config.use?.baseURL).toBe('http://127.0.0.1:4308');
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers).toHaveLength(1);
  expect(servers[0]?.reuseExistingServer).toBe(false);
  const project = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8')
  );
  expect(project.targets['public-copy']).toMatchObject({
    executor: '@nx/playwright:playwright',
    cache: false,
    dependsOn: [],
    options: {
      config: 'apps/website/public-copy.playwright.config.ts',
      skipInstall: true,
    },
  });
});

it('bounds full and scoped local Website setup plus tests without changing external modes', () => {
  for (const environment of [{}, { WEBSITE_E2E_REACT_TOPIC: 'ag-ui-a2ui' }, { WEBSITE_E2E_REACT_TOPIC: 'chat-a2ui' }]) {
    const config = createWebsitePlaywrightConfig(environment);
    expect(config.globalTimeout).toBe(30 * 60 * 1000);
  }
  for (const environment of [{ BASE_URL: 'https://threadplane.ai' }, { WEBSITE_E2E_MODE: 'production' }, { CUSTOM_RUNTIME_BFCACHE: 'true' }, { PRODUCTION_SMOKE: 'true' }]) {
    expect(createWebsitePlaywrightConfig(environment).globalTimeout).toBeUndefined();
  }
  const scoped = createWebsitePlaywrightConfig({ WEBSITE_E2E_REACT_TOPIC: 'ag-ui-a2ui', CI: 'true' });
  expect(scoped.retries).toBe(0);
  expect(scoped.workers).toBe(1);
});

it('scopes Chat Theming Website to two owned servers with zero retries and focused preparation', () => {
  const config = createWebsitePlaywrightConfig({ WEBSITE_E2E_REACT_TOPIC: 'chat-theming', CI: 'true', PLAYWRIGHT_REUSE_EXISTING_SERVER: 'true' });
  expect(config.testMatch).toBe('**/react-theming-preview.spec.ts');
  expect(config.workers).toBe(1);
  expect(config.fullyParallel).toBe(false);
  expect(config.retries).toBe(0);
  expect(config.outputDir).toContain('chat-theming-website');
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers.map(server => server.url)).toEqual(['http://127.0.0.1:4308', 'http://127.0.0.1:4644/__ready']);
  expect(servers.every(server => server.reuseExistingServer === false)).toBe(true);
  expect(servers[1]).toMatchObject({ command: 'node scripts/react-cockpit/serve.mjs chat-theming --backend', gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 } });
  const project = JSON.parse(readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8'));
  expect(project.implicitDependencies).toContain('cockpit-chat-theming-react');
  expect(project.targets.e2e.dependsOn.find((dependency: { target?: string }) => dependency.target === 'build').projects).toContain('cockpit-chat-theming-react');
  expect(project.targets.e2e.dependsOn.find((dependency: { target?: string }) => dependency.target === 'test').projects).toContain('cockpit-chat-theming-python');
});

it('scopes native MAF Website checks to the aimock-backed preview after its build', () => {
  const config = createWebsitePlaywrightConfig({ WEBSITE_E2E_REACT_TOPIC: 'runtimes-microsoft-agent-framework', WEBSITE_E2E_PORT: '4390', PLAYWRIGHT_REUSE_EXISTING_SERVER: 'true' });
  expect(config.testMatch).toBe('**/react-maf-preview.spec.ts');
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers.map(server => server.url)).toEqual(['http://127.0.0.1:4390', 'http://127.0.0.1:4642/__ready']);
  expect(servers[1]).toMatchObject({ command: 'node scripts/react-cockpit/serve.mjs runtimes-microsoft-agent-framework --backend', reuseExistingServer: false });
  const project = JSON.parse(readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8'));
  const name = 'cockpit-runtimes-microsoft-agent-framework-react';
  expect(project.implicitDependencies).toContain(name);
  expect(project.targets.e2e.dependsOn.find((dependency: { target?: string }) => dependency.target === 'build').projects).toContain(name);
  expect(project.targets.e2e.dependsOn.find((dependency: { target?: string }) => dependency.target === 'prepare-fixture').projects).not.toContain(name);
});

it('scopes native Strands Website checks to the aimock-backed preview after its build', () => {
  const config = createWebsitePlaywrightConfig({ WEBSITE_E2E_REACT_TOPIC: 'runtimes-aws-strands', WEBSITE_E2E_PORT: '4390', PLAYWRIGHT_REUSE_EXISTING_SERVER: 'true' });
  expect(config.workers).toBe(1);
  expect(config.fullyParallel).toBe(false);
  expect(config.retries).toBe(0);
  expect(config.testMatch).toBe('**/react-strands-preview.spec.ts');
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers.map(server => server.url)).toEqual(['http://127.0.0.1:4390', 'http://127.0.0.1:4643/__ready']);
  expect(servers[1]).toMatchObject({ command: 'node scripts/react-cockpit/serve.mjs runtimes-aws-strands --backend', reuseExistingServer: false });
  const project = JSON.parse(readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8'));
  const name = 'cockpit-runtimes-aws-strands-react';
  expect(project.implicitDependencies).toContain(name);
  expect(project.targets.e2e.dependsOn.find((dependency: { target?: string }) => dependency.target === 'build').projects).toContain(name);
  expect(project.targets.e2e.dependsOn.find((dependency: { target?: string }) => dependency.target === 'prepare-fixture').projects).not.toContain(name);
});

it('scopes native Mastra Website checks to the aimock-backed preview', () => {
  const config = createWebsitePlaywrightConfig({ WEBSITE_E2E_REACT_TOPIC: 'runtimes-mastra', WEBSITE_E2E_PORT: '4390' });
  expect(config.testMatch).toBe('**/react-mastra-preview.spec.ts');
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers.map(server => server.url)).toEqual(['http://127.0.0.1:4390', 'http://127.0.0.1:4641/__ready']);
  expect(servers[1]).toMatchObject({ command: 'node scripts/react-cockpit/serve.mjs runtimes-mastra --backend', reuseExistingServer: false });
});

describe('Website Playwright configuration', () => {
  it('builds every native React example before starting server readiness clocks', () => {
    const project = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8')
    );
    const prerequisites = project.targets.e2e.dependsOn?.find(
      (dependency: { target?: string }) => dependency.target === 'build'
    )?.projects ?? [];
    expect(new Set(prerequisites).size).toBe(prerequisites.length);
    expect([...prerequisites].sort()).toEqual(
      getCockpitFrontends()
        .filter(frontend => frontend.frontend === 'react')
        .map(frontend => frontend.project)
        .sort()
    );
    const config = createWebsitePlaywrightConfig({ CI: 'true' });
    const servers = Array.isArray(config.webServer) ? config.webServer : [];
    const nativeServer = servers.find(
      server => server.url === 'http://127.0.0.1:4600/__ready'
    );
    expect(nativeServer?.command).toBe('node scripts/react-cockpit/serve.mjs streaming --backend');
    expect(nativeServer?.timeout).toBe(180_000);
    expect(nativeServer?.reuseExistingServer).toBe(false);
  });
  it('builds Element Rendering in fresh Nx prerequisites and uses its own static server', () => {
    const config = createWebsitePlaywrightConfig({ CI: 'true' });
    const servers = Array.isArray(config.webServer) ? config.webServer : [];
    const project = JSON.parse(readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8'));
    expect(project.targets.e2e.dependsOn.find((dependency: { target?: string }) => dependency.target === 'build').projects).toContain('cockpit-render-element-rendering-react');
    expect(servers.find(server => server.url === 'http://127.0.0.1:4618')?.command).toBe('node scripts/react-cockpit/serve.mjs render-element-rendering');
  });
  it('owns the static Computed Functions Angular counterpart', () => {
    const config = createWebsitePlaywrightConfig({CI:'true'});
    const servers = Array.isArray(config.webServer) ? config.webServer : [];
    expect(servers.find(server => server.url === 'http://localhost:4406')?.command).toBe('npx nx run cockpit-render-computed-functions-angular:serve:cockpit --port 4406');
    const project = JSON.parse(readFileSync(resolve(import.meta.dirname,'../project.json'),'utf8'));
    expect(project.implicitDependencies).toContain('cockpit-render-computed-functions-angular');
  });

  it('owns the Tool Views Angular counterpart and twelfth installed React server', () => {
    const config = createWebsitePlaywrightConfig({CI:'true'});
    const servers = Array.isArray(config.webServer) ? config.webServer : [];
    expect(servers.find(server => server.url === 'http://localhost:4322')?.command).toBe('npx nx run cockpit-ag-ui-tool-views-angular:serve:cockpit --port 4322');
    expect(servers.find(server => server.url === 'http://127.0.0.1:4611/__ready')?.command).toBe('node scripts/react-cockpit/serve.mjs ag-ui-tool-views --backend');
    const project = JSON.parse(readFileSync(resolve(import.meta.dirname,'../project.json'),'utf8'));
    expect(project.implicitDependencies).toContain('cockpit-ag-ui-tool-views-angular');
  });
  it('starts the registered owned React servers after exact fresh Nx prerequisites', () => {
    const config = createWebsitePlaywrightConfig({ CI: 'true' });
    const servers = Array.isArray(config.webServer) ? config.webServer : [];
    const expectedUrls = getCockpitFrontends().filter(frontend => frontend.frontend === 'react').map(frontend => `http://127.0.0.1:${frontend.port}`).sort();
    // Previews whose specs drive a backend wait on `<origin>/__ready`.
    const origin = (url = '') => (URL.canParse(url) ? new URL(url).origin : url);
    const reactServers = servers.filter(server => expectedUrls.includes(origin(server.url)));
    expect(reactServers.map(server => origin(server.url)).sort()).toEqual(expectedUrls);
    expect(reactServers.every(server => server.reuseExistingServer === false)).toBe(true);
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4610/__ready')?.command).toBe('node scripts/react-cockpit/serve.mjs ag-ui-interrupts --backend');
    const project = JSON.parse(readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8'));
    const projects = project.targets.e2e.dependsOn.find(
      (dependency: { target?: string }) => dependency.target === 'build'
    ).projects;
    expect([...projects].sort()).toEqual(getCockpitFrontends().filter(frontend => frontend.frontend === 'react').map(frontend => frontend.project).sort());
    expect(new Set(projects).size).toBe(projects.length);
    expect(projects).toContain('cockpit-render-state-management-react');
    expect(projects).toContain('cockpit-render-repeat-loops-react');
    expect(projects).toContain('cockpit-render-registry-react');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4617')?.command).toBe('node scripts/react-cockpit/serve.mjs render-registry');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4616')?.command).toBe('node scripts/react-cockpit/serve.mjs render-repeat-loops');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4615')?.command).toBe('node scripts/react-cockpit/serve.mjs render-state-management');
    expect(projects).toContain('cockpit-ag-ui-interrupts-react');
    expect(projects).toContain('cockpit-ag-ui-tool-views-react');
    expect(projects).toContain('cockpit-ag-ui-json-render-react');
    expect(projects).toContain('cockpit-ag-ui-subagents-react');
    expect(projects).toContain('cockpit-render-spec-rendering-react');
    expect(projects).toContain('cockpit-render-computed-functions-react');
    expect(projects).toContain('cockpit-chat-messages-react');
    expect(projects).toContain('cockpit-chat-input-react');
    expect(projects).toContain('cockpit-chat-threads-react');
    expect(projects).toContain('cockpit-deep-agents-planning-react');
    expect(projects).toContain('cockpit-deep-agents-filesystem-react');
    expect(projects).toContain('cockpit-deep-agents-subagents-react');
    expect(projects).toContain('cockpit-deep-agents-skills-react');
    expect(projects).toContain('cockpit-deep-agents-memory-react');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4632')?.command).toBe('node scripts/react-cockpit/serve.mjs deep-agents-memory --backend');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4631')?.command).toBe('node scripts/react-cockpit/serve.mjs deep-agents-skills --backend');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4630/__ready')?.command).toBe('node scripts/react-cockpit/serve.mjs deep-agents-subagents --backend');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4629')?.command).toBe('node scripts/react-cockpit/serve.mjs deep-agents-filesystem --backend');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4628/__ready')?.command).toBe('node scripts/react-cockpit/serve.mjs deep-agents-planning --backend');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4627')?.command).toBe('node scripts/react-cockpit/serve.mjs chat-generative-ui --backend');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4626')?.command).toBe('npx nx run cockpit-chat-timeline-python:smoke && node scripts/react-cockpit/serve.mjs chat-timeline');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4625')?.command).toBe('npx nx run cockpit-chat-threads-python:smoke && node scripts/react-cockpit/serve.mjs chat-threads');
    expect(projects).toContain('cockpit-chat-subagents-react');
    expect(projects).toContain('cockpit-chat-tool-calls-react');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4624')?.command).toBe('npx nx run cockpit-chat-subagents-python:smoke && node scripts/react-cockpit/serve.mjs chat-subagents');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4623')?.command).toBe('npx nx run cockpit-chat-tool-calls-python:smoke && node scripts/react-cockpit/serve.mjs chat-tool-calls');
    expect(projects).toContain('cockpit-chat-interrupts-react');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4620')?.command).toBe('npx nx run cockpit-chat-messages-python:smoke && node scripts/react-cockpit/serve.mjs chat-messages');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4621')?.command).toBe('npx nx run cockpit-chat-input-python:smoke && node scripts/react-cockpit/serve.mjs chat-input');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4622')?.command).toBe('npx nx run cockpit-chat-interrupts-python:smoke && node scripts/react-cockpit/serve.mjs chat-interrupts');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4619')?.command).toBe('node scripts/react-cockpit/serve.mjs render-computed-functions');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4614')?.command).toBe('node scripts/react-cockpit/serve.mjs render-spec-rendering');
    expect(reactServers.find(server => server.url === 'http://127.0.0.1:4613/__ready')?.command).toBe('node scripts/react-cockpit/serve.mjs ag-ui-subagents --backend');
    expect(reactServers.find(server=>server.url==='http://127.0.0.1:4612/__ready')?.command).toBe('node scripts/react-cockpit/serve.mjs ag-ui-json-render --backend');
  });
  it('never sends a website bypass header to the platform smoke iframe', () => {
    const config = createWebsitePlaywrightConfig({
      PRODUCTION_SMOKE: 'true',
      BASE_URL: 'https://threadplane-123-cacheplane.vercel.app',
      VERCEL_AUTOMATION_BYPASS_SECRET: 'test',
    });
    expect(config.use?.extraHTTPHeaders).toBeUndefined();
  });

  it('sends the Vercel automation bypass only when CI supplies it', () => {
    const withoutSecret = createWebsitePlaywrightConfig({});
    expect(withoutSecret.use?.extraHTTPHeaders).toBeUndefined();

    const withSecret = createWebsitePlaywrightConfig({
      VERCEL_AUTOMATION_BYPASS_SECRET: 'sentinel-value',
    });
    expect(withSecret.use?.extraHTTPHeaders).toEqual({
      'x-vercel-protection-bypass': 'sentinel-value',
      'x-vercel-set-bypass-cookie': 'true',
    });
  });

  it('keeps the production-smoke spec loadable under Playwright CJS transpilation', () => {
    const smoke = readFileSync(
      resolve(__dirname, '../e2e/platform-production-smoke.spec.ts'),
      'utf8'
    );

    // Playwright transpiles specs to CJS, so the ESM-only meta object compiles
    // to a `require` the loaded module cannot resolve and the file silently
    // fails to collect — the job then reports "No tests found" rather than
    // failing. Strip comments first: the spec names the trap in prose so it is
    // not reintroduced, and that mention must not trip this guard.
    const code = smoke
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');

    expect(code).not.toContain('import.meta');
  });

  it('derives the production embedding assertion from the authoritative origin source', () => {
    const smoke = readFileSync(
      resolve(__dirname, '../e2e/platform-production-smoke.spec.ts'),
      'utf8'
    );

    expect(smoke).toContain('runtime-parent-origins.json');
    expect(smoke).toContain('validateRuntimeParentOrigins');
    expect(smoke).toContain('RUNTIME_PARENT_PREVIEW_ORIGINS');
    expect(smoke).not.toContain(
      'frame-ancestors https://threadplane.ai http://localhost:3000'
    );
  });

  it('audits success-path Activity, diagnostics, analytics payloads, and browser logs without printing sensitive values', () => {
    const coverage = readFileSync(
      resolve(__dirname, '../e2e/custom-runtime-targets.spec.ts'),
      'utf8'
    );

    expect(coverage).toContain("page.on('console'");
    expect(coverage).toContain("page.on('pageerror'");
    expect(coverage).toContain("page.on('request'");
    expect(coverage).toContain('request.postData()');
    expect(coverage).toContain('navigator.clipboard.readText()');
    expect(coverage).toContain("getByRole('menuitem', { name: /^Activity");
    expect(coverage).toContain("name: 'Copy diagnostics'");
    expect(coverage).toContain('assertSensitiveValuesAbsent');
    expect(coverage).not.toContain('expect(activityText).not.toContain');
    expect(coverage).not.toContain('expect(diagnosticsText).not.toContain');
  });

  it('never starts local servers for production platform smoke', () => {
    const config = createWebsitePlaywrightConfig({
      PRODUCTION_SMOKE: 'true',
    });

    expect(config.webServer).toBeUndefined();
    // Even a platform invocation without a CLI file filter stays bounded.
    expect(config.testMatch).toBe('**/platform-production-smoke.spec.ts');
    expect(config.testIgnore).toEqual([
      '**/public-copy.spec.ts',
      '**/custom-runtime-targets.spec.ts',
      '**/custom-runtime-bfcache.spec.ts',
      '**/react-ag-ui-a2ui-preview.spec.ts',
      '**/deployed-smoke.spec.ts',
    ]);
  });

  it('skips the fixture-driven specs when BASE_URL points at a deployed site', () => {
    // Keep the legacy discovery comparison free of fixture-only tests.
    const config = createWebsitePlaywrightConfig({
      BASE_URL: 'https://threadplane.ai',
    });

    expect(config.webServer).toBeUndefined();
    expect(config.use).toEqual(
      expect.objectContaining({ baseURL: 'https://threadplane.ai' })
    );
    expect(config.testIgnore).toEqual([
      '**/platform-production-smoke.spec.ts',
      '**/custom-runtime-bfcache.spec.ts',
      '**/public-copy.spec.ts',
      '**/custom-runtime-targets.spec.ts',
      '**/react-ag-ui-a2ui-preview.spec.ts',
      '**/deployed-smoke.spec.ts',
    ]);
  });

  it('holds the runtime frame by its session params rather than the local host', () => {
    // The reduced-motion check needs the runtime to stay in its connecting
    // state so the loader is on screen. Refusing `http://localhost:4300` only
    // does that against the local example app; against the deployed site the
    // frame loads from the production runtime origin, the handshake completes,
    // and the loader is gone before the assertion runs.
    const shell = readFileSync(
      resolve(__dirname, '../e2e/workspace-shell.spec.ts'),
      'utf8'
    );

    expect(shell).not.toContain("page.route('http://localhost:4300/**'");
    expect(shell).toContain("url.searchParams.has('cockpit_cap')");
  });

  it('seeds the runtime origin bypass only when both the origin and the examples secret are set', () => {
    const base = createWebsitePlaywrightConfig({
      BASE_URL: 'https://threadplane-pr-7-cacheplane.vercel.app',
      VERCEL_AUTOMATION_BYPASS_SECRET: 'website-secret',
    });
    expect(base.globalSetup).toBeUndefined();
    expect(base.use?.storageState).toBeUndefined();

    const originOnly = createWebsitePlaywrightConfig({
      BASE_URL: 'https://threadplane-pr-7-cacheplane.vercel.app',
      VERCEL_AUTOMATION_BYPASS_SECRET: 'website-secret',
      RUNTIME_BYPASS_ORIGIN:
        'https://threadplane-examples-pr-7-cacheplane.vercel.app',
    });
    expect(originOnly.globalSetup).toBeUndefined();

    const both = createWebsitePlaywrightConfig({
      BASE_URL: 'https://threadplane-pr-7-cacheplane.vercel.app',
      VERCEL_AUTOMATION_BYPASS_SECRET: 'website-secret',
      VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET: 'examples-secret',
      RUNTIME_BYPASS_ORIGIN:
        'https://threadplane-examples-pr-7-cacheplane.vercel.app',
    });
    expect(both.globalSetup).toMatch(/runtime-bypass-setup\.ts$/);
    expect(both.use?.storageState).toMatch(
      /dist\/apps\/website\/e2e-runtime-bypass\/storage-state\.json$/
    );
    // The examples secret must never ride the global header, which reaches
    // the Website origin on every request.
    expect(JSON.stringify(both.use?.extraHTTPHeaders)).not.toContain(
      'examples-secret'
    );
    // The set-cookie header is dropped so the runtime origin is never asked
    // to issue a cookie for a wrong-project secret.
    expect(both.use?.extraHTTPHeaders).toEqual({
      'x-vercel-protection-bypass': 'website-secret',
    });
  });

  it('starts Website, all migrated runtime apps under custom-runtime E2E, and the fixture', () => {
    const config = createWebsitePlaywrightConfig({});

    expect(config.webServer).toEqual([
      expect.objectContaining({
        command: expect.stringContaining('next dev apps/website'),
        url: 'http://127.0.0.1:4308',
      }),
      expect.objectContaining({
        command: expect.stringContaining(
          'cockpit-langgraph-streaming-angular:serve:cockpit'
        ),
        url: 'http://localhost:4300',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs ag-ui-a2ui --backend',
        url: 'http://127.0.0.1:4647',
        reuseExistingServer: false,
        timeout: 180_000,
      }),
      expect.objectContaining({
        command: expect.stringContaining(
          'cockpit-ag-ui-streaming-angular:serve:cockpit'
        ),
        url: 'http://localhost:4321',
      }),
      expect.objectContaining({
        command: expect.stringContaining(
          'cockpit-ag-ui-interrupts-angular:serve:cockpit'
        ),
        url: 'http://localhost:4320',
      }),
      expect.objectContaining({
        command: 'npx nx run cockpit-ag-ui-tool-views-angular:serve:cockpit --port 4322',
        url: 'http://localhost:4322',
      }),
      expect.objectContaining({command:'npx nx run cockpit-ag-ui-client-tools-angular:serve:cockpit --port 4325',url:'http://localhost:4325'}),
      expect.objectContaining({
        command:'npx nx run cockpit-ag-ui-json-render-angular:serve:cockpit --port 4323',
        url:'http://localhost:4323',
      }),
      expect.objectContaining({
        command: 'npx nx run cockpit-ag-ui-subagents-angular:serve:cockpit --port 4326',
        url: 'http://localhost:4326',
      }),
      expect.objectContaining({
        command: expect.stringContaining(
          'cockpit-chat-threads-angular:serve:cockpit'
        ),
        url: 'http://localhost:4506',
      }),
      expect.objectContaining({
        command: 'npx nx run cockpit-chat-messages-angular:serve:cockpit --port 4501',
        url: 'http://localhost:4501',
      }),
      expect.objectContaining({command:'npx nx run cockpit-render-computed-functions-angular:serve:cockpit --port 4406',url:'http://localhost:4406'}),
      expect.objectContaining({command:'npx nx run cockpit-render-answer-ui-angular:serve:cockpit --port 4407',url:'http://localhost:4407'}),
      expect.objectContaining({
        command: expect.stringContaining('custom-runtime-server.ts'),
        url: 'http://127.0.0.1:4399/health',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs streaming --backend',
        url: 'http://127.0.0.1:4600/__ready',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs interrupts --backend',
        url: 'http://127.0.0.1:4601/__ready',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs memory --backend',
        url: 'http://127.0.0.1:4602/__ready',
      }),
      expect.objectContaining({
        command:
          'node scripts/react-cockpit/serve.mjs client-tools --backend',
        url: 'http://127.0.0.1:4603/__ready',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs persistence --backend',
        url: 'http://127.0.0.1:4604/__ready',
      }),
      expect.objectContaining({
        command:
          'node scripts/react-cockpit/serve.mjs durable-execution --backend',
        url: 'http://127.0.0.1:4605/__ready',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs subgraphs --backend',
        url: 'http://127.0.0.1:4606/__ready',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs time-travel --backend',
        url: 'http://127.0.0.1:4607/__ready',
      }),
      expect.objectContaining({
        command:
          'node scripts/react-cockpit/serve.mjs deployment-runtime --backend',
        url: 'http://127.0.0.1:4608/__ready',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs decisions --backend',
        url: 'http://127.0.0.1:4633/__ready',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs ag-ui-streaming --backend',
        url: 'http://127.0.0.1:4609/__ready',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs ag-ui-interrupts --backend',
        url: 'http://127.0.0.1:4610/__ready',
      }),
      expect.objectContaining({
        command: 'node scripts/react-cockpit/serve.mjs ag-ui-tool-views --backend',
        url: 'http://127.0.0.1:4611/__ready',
      }),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs ag-ui-client-tools --backend',url:'http://127.0.0.1:4640/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs runtimes-mastra --backend',url:'http://127.0.0.1:4641/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs runtimes-microsoft-agent-framework --backend',url:'http://127.0.0.1:4642/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs runtimes-aws-strands --backend',url:'http://127.0.0.1:4643/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs ag-ui-json-render --backend',url:'http://127.0.0.1:4612/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs ag-ui-subagents --backend',url:'http://127.0.0.1:4613/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs render-spec-rendering',url:'http://127.0.0.1:4614'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs render-state-management',url:'http://127.0.0.1:4615'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs render-repeat-loops',url:'http://127.0.0.1:4616'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs render-registry',url:'http://127.0.0.1:4617'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs render-element-rendering',url:'http://127.0.0.1:4618'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs render-computed-functions',url:'http://127.0.0.1:4619'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs render-answer-ui',url:'http://127.0.0.1:4650'}),
      expect.objectContaining({command:'npx nx run cockpit-chat-messages-python:smoke && node scripts/react-cockpit/serve.mjs chat-messages',url:'http://127.0.0.1:4620'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs chat-theming --backend',url:'http://127.0.0.1:4644/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs chat-debug --backend',url:'http://127.0.0.1:4645/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs chat-a2ui --backend',url:'http://127.0.0.1:4646'}),
      expect.objectContaining({command:'npx nx run cockpit-chat-input-python:smoke && node scripts/react-cockpit/serve.mjs chat-input',url:'http://127.0.0.1:4621'}),
      expect.objectContaining({command:'npx nx run cockpit-chat-interrupts-python:smoke && node scripts/react-cockpit/serve.mjs chat-interrupts',url:'http://127.0.0.1:4622'}),
      expect.objectContaining({command:'npx nx run cockpit-chat-tool-calls-python:smoke && node scripts/react-cockpit/serve.mjs chat-tool-calls',url:'http://127.0.0.1:4623'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs deep-agents-planning --backend',url:'http://127.0.0.1:4628/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs deep-agents-filesystem --backend',url:'http://127.0.0.1:4629'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs deep-agents-subagents --backend',url:'http://127.0.0.1:4630/__ready'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs deep-agents-skills --backend',url:'http://127.0.0.1:4631'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs deep-agents-memory --backend',url:'http://127.0.0.1:4632'}),
      expect.objectContaining({command:'node scripts/react-cockpit/serve.mjs chat-generative-ui --backend',url:'http://127.0.0.1:4627'}),
      expect.objectContaining({command:'npx nx run cockpit-chat-timeline-python:smoke && node scripts/react-cockpit/serve.mjs chat-timeline',url:'http://127.0.0.1:4626'}),
      expect.objectContaining({command:'npx nx run cockpit-chat-threads-python:smoke && node scripts/react-cockpit/serve.mjs chat-threads',url:'http://127.0.0.1:4625'}),
      expect.objectContaining({command:'npx nx run cockpit-chat-subagents-python:smoke && node scripts/react-cockpit/serve.mjs chat-subagents',url:'http://127.0.0.1:4624'}),
    ]);
    expect(config.testIgnore).toEqual([
      '**/platform-production-smoke.spec.ts',
      '**/custom-runtime-bfcache.spec.ts',
      // The public-copy gate crawls every sitemap route, which is seconds
      // against a prebuilt server and minutes against `next dev`. It belongs to
      // production mode, not the ordinary dev suite.
      '**/public-copy.spec.ts',
      '**/deployed-smoke.spec.ts',
    ]);
    expect(config.use).toEqual(
      expect.objectContaining({ baseURL: 'http://127.0.0.1:4308' })
    );
    expect(config.use).toEqual(
      expect.objectContaining({ trace: 'off', video: 'off' })
    );
  });

  it('uses the production Website server and only the real BFCache test for lifecycle coverage', () => {
    const config = createWebsitePlaywrightConfig({
      CUSTOM_RUNTIME_BFCACHE: 'true',
    });
    const webServers = Array.isArray(config.webServer) ? config.webServer : [];

    expect(config.testMatch).toBe('**/custom-runtime-bfcache.spec.ts');
    expect(webServers[0]?.command).toContain(
      'nx build website --configuration=production --skip-nx-cache'
    );
    expect(webServers[0]?.command).toContain(
      `nx serve website --configuration=production --port=${process.env['WEBSITE_E2E_PORT'] ?? 4308} --excludeTaskDependencies`
    );
    expect(webServers[0]?.timeout).toBe(180_000);
    expect(webServers[1]?.command).toContain(
      'build cockpit-langgraph-streaming-angular --configuration=cockpit'
    );
    expect(webServers).toHaveLength(3);
    expect(config.projects?.[0]?.use?.launchOptions).toEqual({
      channel: 'chromium',
      ignoreDefaultArgs: ['--disable-back-forward-cache'],
      args: ['--enable-features=BackForwardCache'],
    });
  });
});

it('owns the AG-UI Client Tools preview and its aimock backend without reusing a foreign server', () => {
  const config = createWebsitePlaywrightConfig({ PLAYWRIGHT_REUSE_EXISTING_SERVER: 'true' });
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers.find(server => server.url === 'http://127.0.0.1:4640/__ready')).toMatchObject({
    command: 'node scripts/react-cockpit/serve.mjs ag-ui-client-tools --backend',
    timeout: 180_000, reuseExistingServer: false,
  });
  const project = JSON.parse(readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8'));
  expect(project.implicitDependencies).toContain('cockpit-ag-ui-client-tools-react');
  expect(project.targets.e2e.dependsOn.find((dependency: { target?: string }) => dependency.target === 'build').projects).toContain('cockpit-ag-ui-client-tools-react');
});

it('scopes native Chat A2UI checks to Website and the exact owned React server', () => {
  const config = createWebsitePlaywrightConfig({ WEBSITE_E2E_REACT_TOPIC: 'chat-a2ui', WEBSITE_E2E_PORT: '4390', CI: 'true', PLAYWRIGHT_REUSE_EXISTING_SERVER: 'true' });
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers.map(server => server.url)).toEqual(['http://127.0.0.1:4390', 'http://127.0.0.1:4646']);
  expect(servers.every(server => server.reuseExistingServer === false)).toBe(true);
  expect(servers[1]?.command).toBe('node scripts/react-cockpit/serve.mjs chat-a2ui --backend');
  expect(config.testMatch).toBe('**/react-chat-a2ui-preview.spec.ts');
  expect(config.workers).toBe(1);
  expect(config.retries).toBe(0);
});

it('scopes native AG-UI A2UI checks to Website and the prepared owned React server', () => {
  const config = createWebsitePlaywrightConfig({ WEBSITE_E2E_REACT_TOPIC: 'ag-ui-a2ui', WEBSITE_E2E_PORT: '4390', CI: 'true', PLAYWRIGHT_REUSE_EXISTING_SERVER: 'true' });
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers.map(server => server.url)).toEqual(['http://127.0.0.1:4390', 'http://127.0.0.1:4647']);
  expect(servers.every(server => server.reuseExistingServer === false)).toBe(true);
  expect(servers[1]?.command).toBe('node scripts/react-cockpit/serve.mjs ag-ui-a2ui --backend');
  expect(config.testMatch).toBe('**/react-ag-ui-a2ui-preview.spec.ts');
  expect(config.workers).toBe(1);
  expect(config.retries).toBe(0);
  for (const environment of [{ BASE_URL: 'https://example.test' }, { PRODUCTION_SMOKE: 'true' }, { WEBSITE_E2E_MODE: 'production' }]) {
    const passive = createWebsitePlaywrightConfig(environment);
    expect(passive.testIgnore).toContain('**/react-ag-ui-a2ui-preview.spec.ts');
    const passiveServers = Array.isArray(passive.webServer) ? passive.webServer : [];
    expect(passiveServers.some(server => server.url === 'http://127.0.0.1:4647')).toBe(false);
  }
});

it('scopes native client-tools checks to the Website and exact two owned frontend servers', () => {
  const config = createWebsitePlaywrightConfig({ WEBSITE_E2E_REACT_TOPIC: 'ag-ui-client-tools', WEBSITE_E2E_PORT: '4390' });
  const servers = Array.isArray(config.webServer) ? config.webServer : [];
  expect(servers.map(server => server.url)).toEqual(['http://127.0.0.1:4390', 'http://localhost:4325', 'http://127.0.0.1:4640/__ready']);
  expect(config.testMatch).toBe('**/react-ag-ui-client-tools-preview.spec.ts');
});
