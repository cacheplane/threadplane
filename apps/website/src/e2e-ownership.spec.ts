// @vitest-environment node
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { websiteSuites } from '../e2e-suites';

type Suite = {
  title?: string;
  suites?: Suite[];
  specs?: {
    file: string;
    title: string;
    tags: string[];
    tests: {
      projectName: string;
      annotations: { type: string; description?: string }[];
    }[];
  }[];
};

type Case = { key: string; file: string; built: boolean; covered?: string[] };

function cases(suite: Suite, parents: string[] = []): Case[] {
  const path = suite.title ? [...parents, suite.title] : parents;
  return [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map((test) => ({
        key: JSON.stringify([test.projectName, ...path, spec.title]),
        covered: test.annotations
          .filter((a) => a.type === 'covers' && a.description)
          .map((a) =>
            JSON.stringify([test.projectName, ...path, a.description])
          ),
        file: spec.file,
        built: spec.tags.includes('built'),
      }))
    ),
    ...(suite.suites ?? []).flatMap((child) => cases(child, path)),
  ];
}

const root = resolve(import.meta.dirname, '../../..');
const keys = (tests: Case[]) => tests.map((test) => test.key).sort();
function coverageKeys(tests: Case[]) {
  const owned = tests.flatMap((test) => [test.key, ...(test.covered ?? [])]);
  expect(new Set(owned).size, 'duplicate coverage owner').toBe(owned.length);
  return new Set(owned);
}

// Grid steps span several files, so compare their titles without the file path.
function assertGridCoverage(tests: Case[]) {
  const steps = tests
    .flatMap((test) => test.covered ?? [])
    .map((key): string => JSON.parse(key).at(-1))
    .filter((title) => title.startsWith('grid spacing on '));
  const routes = new Set(
    steps.map((title) => title.replace(/ at \d+px$/, ''))
  );
  expect(routes.size).toBeGreaterThanOrEqual(55);
  const expected = [...routes].flatMap((route) =>
    [320, 375, 768, 1024, 1440, 1920].map((width) => `${route} at ${width}px`)
  );
  expect(steps.sort()).toEqual(expected.sort());
}

const home =
  /^home-(hero|capabilities|airport|architecture|no-runtime|editorial|stage|bundle)\.spec\.ts$/;

// Compare multisets, not just counts. Removing one case and duplicating
// another in a different runner must not leave the gate green.
function assertCoverage(all: Case[], local: Case[], built: Case[]) {
  expect(keys(local)).toEqual(keys(all.filter((test) => !test.built)));
  expect(keys(built)).toEqual(
    keys(all.filter((test) => test.built || home.test(test.file)))
  );
}

it('uses the measured test fixture in every Website browser spec', () => {
  const dir = join(root, 'apps/website/e2e');
  const missing = readdirSync(dir)
    .filter((name) => name.endsWith('.spec.ts'))
    .filter(
      (name) =>
        !/from ['"]\.\/fixtures\/website-test['"]/.test(
          readFileSync(join(dir, name), 'utf8')
        )
    );
  expect(missing, 'Import test from ./fixtures/website-test').toEqual([]);
});

it('retains one owner per original title when sharing a page', () => {
  const pricing = {
    key: 'plans',
    file: 'website.spec.ts',
    built: false,
    covered: ['links'],
  };
  expect(coverageKeys([pricing])).toEqual(new Set(['plans', 'links']));
  expect(() =>
    coverageKeys([pricing, { ...pricing, key: 'links', covered: [] }])
  ).toThrow();
});

it('rejects a missing production check or duplicate runtime owner', () => {
  const blog = { key: 'figure', file: 'blog.spec.ts', built: true };
  const runtime = {
    key: 'stream',
    file: 'react-streaming-preview.spec.ts',
    built: false,
  };
  expect(() => assertCoverage([blog, runtime], [runtime], [])).toThrow();
  expect(() =>
    assertCoverage([blog, runtime], [runtime, runtime], [blog])
  ).toThrow();
});

it('assigns the full browser inventory locally and limits deployed discovery to smoke', () => {
  const work = mkdtempSync(join(tmpdir(), 'website-ownership-'));
  const inventory: Record<string, string[]> = {};
  function list(
    name: string,
    config: string,
    env: Record<string, string> = {}
  ) {
    const report = join(work, name + '.json');
    execFileSync(
      process.execPath,
      [
        join(root, 'node_modules/playwright/cli.js'),
        'test',
        '--config=apps/website/' + config + 'playwright.config.ts',
        '--list',
        '--reporter=json',
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          CI: 'true',
          BASE_URL: '',
          WEBSITE_METRICS_PHASE: '',
          WEBSITE_E2E_MODE: '',
          PRODUCTION_SMOKE: '',
          CUSTOM_RUNTIME_BFCACHE: '',
          WEBSITE_E2E_REACT_TOPIC: '',
          RUNTIME_BYPASS_ORIGIN: '',
          VERCEL_AUTOMATION_BYPASS_SECRET: '',
          VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET: '',
          PLAYWRIGHT_JSON_OUTPUT_FILE: report,
          ...env,
        },
        timeout: 45_000,
        stdio: 'pipe',
      }
    );
    const data = JSON.parse(readFileSync(report, 'utf8'));
    expect(data.errors, name).toEqual([]);
    const tests = cases(data);
    expect(tests.length, name).toBeGreaterThan(0);
    inventory[name] = keys(tests);
    return tests;
  }

  try {
    const all = list('all', '');
    // Freeze pre-cutover identities from 3c92bd120. New cases may be added
    // freely. A rename or consolidation must account for the original case.
    const baseline = readFileSync(
      join(import.meta.dirname, 'fixtures/website-coverage.txt'),
      'utf8'
    )
      .trim()
      .split(/\r?\n/);
    const discovered = coverageKeys(all);
    expect(baseline.filter((key) => !discovered.has(key))).toEqual([]);
    const local = websiteSuites.flatMap((name) =>
      list(name, 'e2e-' + name + '.')
    );
    const built = list('built', 'built.');
    assertCoverage(all, local, built);
    assertGridCoverage(local);
    expect(built.filter((test) => test.built).length).toBeGreaterThanOrEqual(
      45
    );
    expect(
      coverageKeys(built.filter((test) => home.test(test.file))).size
    ).toBeGreaterThanOrEqual(36);

    // Reproduce the former BASE_URL selection without network or credentials.
    const old = list('legacy', '', { BASE_URL: 'https://preview.invalid' });
    const owned = new Set(keys([...local, ...built]));
    expect(keys(old).filter((key) => !owned.has(key))).toEqual([]);
    const copy = list('copy', 'public-copy.');
    const restore = list('bfcache', 'bfcache.');
    const platform = list('platform', '', {
      BASE_URL: 'https://threadplane.ai',
      PRODUCTION_SMOKE: 'true',
    });
    for (const [file, tests] of [
      ['public-copy', copy],
      ['custom-runtime-bfcache', restore],
      ['platform-production-smoke', platform],
    ] as const) {
      expect([...new Set(tests.map((test) => test.file))]).toEqual([
        file + '.spec.ts',
      ]);
    }
    expect(restore).toHaveLength(1);
    // A single sitemap crawl can cover several routes. Check that the gate
    // still selects each group even when checks share a page visit.
    expect(copy.map(({ key }) => JSON.parse(key).at(-2))).toEqual(
      expect.arrayContaining(['public copy boundary', 'canonical policy surface', 'retired routes'])
    );
    expect(platform.length).toBeGreaterThanOrEqual(110);
    for (const phase of ['preview', 'immutable', 'production']) {
      const preview = phase === 'preview';
      const tests = list(phase, 'deployed-smoke.', {
        WEBSITE_SMOKE_PHASE: phase,
        BASE_URL: preview
          ? 'https://threadplane-pr-1-cacheplane.vercel.app'
          : phase === 'immutable'
          ? 'https://threadplane-123456789-cacheplane.vercel.app'
          : 'https://threadplane.ai',
        EXAMPLES_URL: preview
          ? 'https://threadplane-examples-pr-1-cacheplane.vercel.app'
          : 'https://examples.threadplane.ai',
        DOCS_DEPLOYMENT_REVISION: '0'.repeat(40),
        VERCEL_AUTOMATION_BYPASS_SECRET: 'unused',
        VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET: 'unused',
      });
      expect(tests).toHaveLength(preview ? 8 : 7);
      expect(tests.some((test) => test.key.includes('Angular streaming'))).toBe(
        preview
      );
      expect([...new Set(tests.map((test) => test.file))]).toEqual([
        'deployed-smoke.spec.ts',
      ]);
    }
    if (process.env['WEBSITE_COVERAGE_INVENTORY']) {
      const dir = join(root, 'dist/website-metrics');
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'inventory.json'),
        JSON.stringify(inventory, null, 2)
      );
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}, 180_000);
