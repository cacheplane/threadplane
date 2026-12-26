import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { getCockpitFrontends } from '@threadplane/cockpit-registry';
import { deployedSurfaceSpecs, runtimeSpecs, websiteSuites, suiteFrontends, previewSpec } from '../e2e-suites';
import {
  createDeployedWebsitePlaywrightConfig,
  createWebsiteSuitePlaywrightConfig,
} from '../suite.playwright.config';
import { createWebsitePlaywrightConfig } from '../playwright.config';
import { poolAngularServers } from '../angular-startup';
import { poolAgentServers } from '../agents-startup';

const root = resolve(import.meta.dirname, '..');
const project = JSON.parse(readFileSync(resolve(root, 'project.json'), 'utf8'));

it('assigns every React preview spec and registered frontend to exactly one group', () => {
  const frontends = websiteSuites
    .filter((s) => s !== 'control-plane')
    .flatMap((s) => suiteFrontends(s));
  expect(frontends.map((f) => f.project).sort()).toEqual(
    getCockpitFrontends()
      .filter((f) => f.frontend === 'react')
      .map((f) => f.project)
      .sort()
  );
  expect(frontends.map(previewSpec).sort()).toEqual(
    readdirSync(resolve(root, 'e2e'))
      .filter((f) => /^react-.*-preview\.spec\.ts$/.test(f))
      .sort()
  );
});

it('preserves all prerequisite proofs across the grouped targets', () => {
  const pairs = (dependencies: { target: string; projects: string[] }[]) =>
    dependencies.flatMap((d) => d.projects.map((p) => `${p}:${d.target}`));
  const grouped = new Set<string>();
  for (const suite of websiteSuites) {
    const browser = project.targets[`e2e-${suite}`];
    const expected = ['website:generate-api-docs'];
    if (suite === 'site' || suite === 'control-plane') {
      expected.push('website:build-a2ui-gallery', 'website:build-chat-gallery', 'website:build-render-gallery');
    }
    if (suite !== 'site') expected.push(`website:prepare-${suite}`);
    // CI restores the static outputs and runs the preparation target before
    // Playwright. No local-only dependency may silently fall out of CI.
    expect(pairs(browser.dependsOn).sort()).toEqual(expected.sort());
    for (const proof of expected) grouped.add(proof);
    if (suite !== 'site') {
      const runtime = project.targets[`prepare-${suite}`];
      expect(runtime.executor).toBe('nx:noop');
      for (const proof of pairs(runtime.dependsOn)) grouped.add(proof);
    }
  }
  for (const proof of pairs(project.targets.e2e.dependsOn))
    expect(grouped.has(proof), proof).toBe(true);
  for (const suite of websiteSuites) {
    const target = project.targets[`e2e-${suite}`];
    expect(target).toMatchObject({
      cache: false,
      options: { skipInstall: true },
    });
    expect(
      (project.targets[`prepare-${suite}`]?.dependsOn ?? [])
        .find((d: { target: string }) => d.target === 'build')
        ?.projects.sort() ?? []
    ).toEqual(
      suiteFrontends(suite)
        .map((f) => f.project)
        .sort()
    );
  }
});

it('starts only each group’s runtimes while retaining the original server contracts', () => {
  const original = createWebsitePlaywrightConfig({});
  const all = Array.isArray(original.webServer) ? original.webServer : [];
  const selectedUrls = new Set<string>();
  for (const suite of websiteSuites) {
    const config = createWebsiteSuitePlaywrightConfig(suite, {});
    const servers = Array.isArray(config.webServer) ? config.webServer : [];
    expect(servers.length).toBeLessThan(all.length);
    expect(servers[0]).toEqual(all[0]);
    for (const server of servers) {
      expect(all).toContainEqual(server);
      selectedUrls.add(server.url ?? '');
    }
    for (const frontend of suiteFrontends(suite))
      expect(
        servers.some(
          (s) => new URL(s.url ?? '').port === String(frontend.port)
        ),
        frontend.project
      ).toBe(true);
    expect(config.projects).toEqual(original.projects);
    expect(config.retries).toEqual(original.retries);
    expect(config.testMatch).toEqual(
      suite === 'site'
        ? undefined
        : suite === 'control-plane'
        ? runtimeSpecs.map((file) => `**/${file}`)
        : suiteFrontends(suite).map((f) => `**/${previewSpec(f)}`)
    );
    expect(config.testIgnore).toEqual([
      ...(original.testIgnore as string[]),
      ...(suite === 'site'
        ? ['**/react-*-preview.spec.ts', ...runtimeSpecs.map((file) => `**/${file}`)]
        : []),
    ]);
  }
  expect([...selectedUrls].sort()).toEqual(all.map((s) => s.url ?? '').sort());
});

describe('public surface ownership', () => {
  it.each(['site', 'control-plane'] as const)('omits duplicate %s executions only with an explicit deployed owner', (suite) => {
    const full = createWebsiteSuitePlaywrightConfig(suite, {});
    const owned = createWebsiteSuitePlaywrightConfig(suite, {
      WEBSITE_E2E_DEPLOYED_OWNER: 'true',
    });
    expect(owned.testIgnore).toEqual([
      ...(full.testIgnore as string[]),
      ...deployedSurfaceSpecs.map((file) => `**/${file}`),
    ]);
    for (const file of [
      'custom-runtime-targets', 'workspace-shell', 'workspace-mode-history',
      'workspace-run-announcement', 'home-stage', 'docs-deep-link', 'docs-shell',
      'render-spec-docs-hydration',
    ]) expect(deployedSurfaceSpecs).not.toContain(`${file}.spec.ts`);
    expect(owned.webServer).toEqual(full.webServer);
    expect(owned.projects).toEqual(full.projects);
    expect(owned.retries).toEqual(full.retries);
    expect(owned.testMatch).toEqual(full.testMatch);
    for (const value of [undefined, '', 'false', 'true ']) {
      expect(createWebsiteSuitePlaywrightConfig(suite, {
        WEBSITE_E2E_DEPLOYED_OWNER: value,
      })).toEqual(full);
    }
  });

  it('keeps the other local groups and the deployed suite complete', () => {
    for (const suite of websiteSuites.filter(s => s !== 'site' && s !== 'control-plane')) {
      expect(createWebsiteSuitePlaywrightConfig(suite, {
        WEBSITE_E2E_DEPLOYED_OWNER: 'true',
      })).toEqual(createWebsiteSuitePlaywrightConfig(suite, {}));
    }
    const env = { BASE_URL: 'https://preview.example.test' };
    expect(createDeployedWebsitePlaywrightConfig({
      ...env, WEBSITE_E2E_DEPLOYED_OWNER: 'true',
    })).toEqual(createDeployedWebsitePlaywrightConfig(env));
  });
});

describe('bounded Angular startup', () => {
  it('rejects missing or interleaved Angular servers instead of crossing a startup barrier', () => {
    const config = createWebsiteSuitePlaywrightConfig('control-plane', { CI: 'true' });
    const servers = Array.isArray(config.webServer) ? config.webServer : [];
    expect(() => poolAngularServers(servers.filter((_, index) => index !== 1))).toThrow(/nine/);
    const interleaved = [...servers];
    interleaved.splice(2, 0, { command: 'fixture', url: 'http://localhost:9999' });
    expect(() => poolAngularServers(interleaved)).toThrow(/contiguous/);
  });

  it('preserves every server contract and browser setting when pooling the nine Angular servers', () => {
    const environment = { CI: 'true', WEBSITE_E2E_DEPLOYED_OWNER: 'true' };
    const original = createWebsiteSuitePlaywrightConfig('control-plane', environment);
    const pooled = createWebsiteSuitePlaywrightConfig('control-plane', {
      ...environment, WEBSITE_ANGULAR_STARTUP: '2',
    });
    const servers = Array.isArray(pooled.webServer) ? pooled.webServer : [];
    const pool = servers.find(s => s.command === 'exec node scripts/website-angular-startup.mjs');
    expect(pool).toBeDefined();
    const angular = JSON.parse(pool?.env?.['WEBSITE_ANGULAR_SERVERS'] ?? '[]');
    expect(angular).toHaveLength(9);
    expect(servers.flatMap(s => s === pool ? angular : [s])).toEqual(original.webServer);
    expect(pool).toMatchObject({
      cwd: '../..',
      wait: { stdout: /Website Angular servers ready/ },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
      timeout: angular.reduce((sum: number, s: { timeout?: number }) => sum + (s.timeout ?? 60_000), 0),
    });
    expect({ ...pooled, webServer: undefined }).toEqual({ ...original, webServer: undefined });
    // Main/manual/fork checks retain their complete local selection too.
    expect(createWebsiteSuitePlaywrightConfig('control-plane', {
      CI: 'true', WEBSITE_ANGULAR_STARTUP: '2',
    }).testIgnore).toEqual(createWebsiteSuitePlaywrightConfig('control-plane', {
      CI: 'true',
    }).testIgnore);
  });

  it('serves the same six AG-UI Angular previews and leaves every other server and browser setting intact', () => {
    const original = createWebsiteSuitePlaywrightConfig('ag-ui', { CI: 'true' });
    const pooled = createWebsiteSuitePlaywrightConfig('ag-ui', {
      CI: 'true', WEBSITE_ANGULAR_STARTUP: '2',
    });
    const servers = Array.isArray(pooled.webServer) ? pooled.webServer : [];
    const pool = servers.find(s => s.command === 'exec node scripts/website-angular-startup.mjs');
    const angular = JSON.parse(pool?.env?.['WEBSITE_ANGULAR_SERVERS'] ?? '[]');
    expect(angular.map((s: { url: string }) => new URL(s.url).port)).toEqual([
      '4321', '4320', '4322', '4325', '4323', '4326',
    ]);
    expect({ ...pooled, webServer: servers.flatMap(s => s === pool ? angular : [s]) }).toEqual(original);
    expect(() => poolAngularServers(angular.slice(1), 'ag-ui')).toThrow(/six/);
    expect(() => createWebsiteSuitePlaywrightConfig('ag-ui', { WEBSITE_ANGULAR_STARTUP: '2' })).toThrow(/CI/);
    expect(() => createWebsiteSuitePlaywrightConfig('ag-ui', { CI: 'true', WEBSITE_ANGULAR_STARTUP: '3' })).toThrow(/2/);
  });

  it('requires the explicit CI opt-in and leaves the other suites unchanged', () => {
    for (const suite of websiteSuites.filter(s => s !== 'control-plane' && s !== 'ag-ui')) {
      expect(createWebsiteSuitePlaywrightConfig(suite, {
        CI: 'true', WEBSITE_ANGULAR_STARTUP: '2',
      })).toEqual(createWebsiteSuitePlaywrightConfig(suite, { CI: 'true' }));
    }
    expect(() => createWebsiteSuitePlaywrightConfig('control-plane', {
      WEBSITE_ANGULAR_STARTUP: '2',
    })).toThrow(/CI/);
    expect(() => createWebsiteSuitePlaywrightConfig('control-plane', {
      CI: 'true', WEBSITE_ANGULAR_STARTUP: '3',
    })).toThrow(/2/);
    const deployed = { CI: 'true', BASE_URL: 'https://preview.example.test' };
    expect(createDeployedWebsitePlaywrightConfig({
      ...deployed, WEBSITE_ANGULAR_STARTUP: '2',
    })).toEqual(createDeployedWebsitePlaywrightConfig(deployed));
  });
});

describe('bounded Agents startup', () => {
  it('rejects missing, duplicate or interleaved preview servers', () => {
    const config = createWebsiteSuitePlaywrightConfig('agents', { CI: 'true' });
    const servers = Array.isArray(config.webServer) ? config.webServer : [];
    const first = servers.findIndex(s => s.command.startsWith('node scripts/react-cockpit/serve.mjs deep-agents-'));
    expect(first).toBeGreaterThan(0);
    expect(() => poolAgentServers(servers.filter((_, i) => i !== first))).toThrow(/five/);
    const duplicates = [...servers];
    duplicates[first] = duplicates[first + 1];
    expect(() => poolAgentServers(duplicates)).toThrow(/unique/);
    const interleaved = [...servers];
    interleaved.splice(first + 1, 0, { command: 'fixture', url: 'http://localhost:9999' });
    expect(() => poolAgentServers(interleaved)).toThrow(/contiguous/);
  });

  it('preserves all five complete preview server commands, startup barriers and browser settings', () => {
    const environment = { CI: 'true', WEBSITE_E2E_DEPLOYED_OWNER: 'true' };
    const original = createWebsiteSuitePlaywrightConfig('agents', environment);
    const pooled = createWebsiteSuitePlaywrightConfig('agents', {
      ...environment, WEBSITE_AGENTS_STARTUP: '2',
    });
    const servers = Array.isArray(pooled.webServer) ? pooled.webServer : [];
    const pool = servers.find(s => s.command === 'exec node scripts/website-agents-startup.mjs');
    expect(pool).toBeDefined();
    const children = JSON.parse(pool?.env?.['WEBSITE_AGENTS_SERVERS'] ?? '[]');
    expect(children).toHaveLength(5);
    expect(servers.flatMap(s => s === pool ? children : [s])).toEqual(original.webServer);
    expect(children.map((s: { url: string }) => new URL(s.url).port).sort()).toEqual(['4628', '4629', '4630', '4631', '4632']);
    expect(children.every((s: { command: string; timeout: number }) => s.command.endsWith(' --backend') && s.timeout === 180_000)).toBe(true);
    expect(pool).toMatchObject({
      cwd: '../..', timeout: 900_000,
      wait: { stdout: /Website Agents servers ready/ },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
    });
    expect({ ...pooled, webServer: undefined }).toEqual({ ...original, webServer: undefined });
  });

  it('requires explicit CI concurrency two and leaves every other group and deployed mode unchanged', () => {
    expect(() => createWebsiteSuitePlaywrightConfig('agents', { WEBSITE_AGENTS_STARTUP: '2' })).toThrow(/CI/);
    expect(() => createWebsiteSuitePlaywrightConfig('agents', { CI: 'true', WEBSITE_AGENTS_STARTUP: '3' })).toThrow(/2/);
    for (const suite of websiteSuites.filter(s => s !== 'agents')) {
      const env = { CI: 'true', WEBSITE_ANGULAR_STARTUP: '2' };
      expect(createWebsiteSuitePlaywrightConfig(suite, { ...env, WEBSITE_AGENTS_STARTUP: '2' })).toEqual(createWebsiteSuitePlaywrightConfig(suite, env));
    }
    const deployed = { CI: 'true', BASE_URL: 'https://preview.example.test' };
    expect(createDeployedWebsitePlaywrightConfig({ ...deployed, WEBSITE_AGENTS_STARTUP: '2' })).toEqual(createDeployedWebsitePlaywrightConfig(deployed));
  });
});

describe('deployed suite', () => {
  it('keeps the existing deployed selection, bypass setup and browser settings without local prerequisites', () => {
    const env = {
      BASE_URL: 'https://preview.example.test',
      RUNTIME_BYPASS_ORIGIN: 'https://runtime.example.test',
      VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET: 'test-secret',
      VERCEL_AUTOMATION_BYPASS_SECRET: 'test-secret',
      CI: 'true',
    };
    expect(createDeployedWebsitePlaywrightConfig(env)).toEqual(
      createWebsitePlaywrightConfig(env)
    );
    expect(project.targets['deployed-e2e']).toMatchObject({
      cache: false,
      dependsOn: [],
      options: { skipInstall: true },
    });
  });
  it.each([
    undefined,
    '',
    'http://localhost:4308',
    'https://user:password@example.test',
    'https://example.test/path',
    'https://example.test?query=1',
  ])('rejects an absent or non-origin deployment URL: %s', (BASE_URL) => {
    expect(() => createDeployedWebsitePlaywrightConfig({ BASE_URL })).toThrow(
      /BASE_URL/
    );
  });
  it('rejects modes that silently narrow the suite', () => {
    for (const key of [
      'WEBSITE_E2E_MODE',
      'PRODUCTION_SMOKE',
      'CUSTOM_RUNTIME_BFCACHE',
      'WEBSITE_E2E_REACT_TOPIC',
    ]) {
      expect(() =>
        createDeployedWebsitePlaywrightConfig({
          BASE_URL: 'https://example.test',
          [key]: 'true',
        })
      ).toThrow(/mode/);
      expect(() =>
        createWebsiteSuitePlaywrightConfig('agents', { [key]: 'true' })
      ).toThrow(/mode/);
    }
    expect(() =>
      createWebsiteSuitePlaywrightConfig('agents', {
        BASE_URL: 'https://example.test',
      })
    ).toThrow(/BASE_URL/);
  });
});
