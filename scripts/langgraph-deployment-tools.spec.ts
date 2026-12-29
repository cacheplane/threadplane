import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { capabilities } from '@threadplane/cockpit-registry';

const repo = resolve(__dirname, '..');
const urls = JSON.parse(
  readFileSync(resolve(repo, 'deployment-urls.json'), 'utf8')
);
const { graphs } = JSON.parse(
  readFileSync(resolve(repo, 'deployments/shared-dev/langgraph.json'), 'utf8')
);
let root: string;
let failAt: string;

beforeEach(() => {
  failAt = '';
  root = mkdtempSync(resolve(tmpdir(), 'deployment-tools-'));
  mkdirSync(resolve(root, 'scripts'));
  // Keep the real graph reader and its dependencies in the workspace.
  writeFileSync(
    resolve(root, 'scripts/verify-shared-deployment.ts'),
    `export * from ${JSON.stringify(
      resolve(__dirname, 'verify-shared-deployment.ts')
    )};`
  );
  writeFileSync(resolve(root, 'deployment-urls.json'), JSON.stringify(urls));
  writeFileSync(
    resolve(root, 'mock.mjs'),
    `
    globalThis.fetch = async (url, options) => {
      if ((options.method ?? 'GET') !== 'GET' || options.body) throw Error('Unexpected write');
      if (options.redirect !== 'error') throw Error('Redirect allowed');
      console.log('fetch', url);
      if (process.env.FAIL_AT && url.endsWith(process.env.FAIL_AT)) {
        return Response.json({ ok: true, type: 'ai' }, { status: 503 });
      }
      if (url.endsWith('/ok')) return Response.json({ ok: true });
      if (!url.endsWith('/graph')) throw Error('Unexpected endpoint');
      console.log('assistant', url.split('/').at(-2));
      return Response.json({
        nodes: [{id: '__start__'}, {id: 'generate'}],
        edges: [{source: '__start__', target: 'generate'}],
      });
    };
  `
  );
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function run(script: string, ...args: string[]) {
  const target = resolve(root, 'scripts', script);
  copyFileSync(resolve(__dirname, script), target);
  return spawnSync(
    process.execPath,
    [
      '--import',
      require.resolve('tsx'),
      '--import',
      './mock.mjs',
      target,
      ...args,
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, LANGSMITH_API_KEY: '', FAIL_AT: failAt },
    }
  );
}

describe('manual deployment verification', () => {
  it.each(['/ok', '/assistants/da-planning/graph'])(
    'fails a smoke check on an HTTP error from %s even with a success-shaped body',
    (endpoint) => {
      failAt = endpoint;
      const result = run(
        'verify-langgraph-deployments.ts',
        '--capability',
        'planning',
        '--smoke'
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('503');
    }
  );

  it.each(['typo', 'toString', undefined])(
    'rejects selector %s before sending requests',
    (name) => {
      const result = run(
        'verify-langgraph-deployments.ts',
        '--capability',
        ...(name ? [name] : [])
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/capability/i);
      expect(result.stdout).not.toContain('fetch ');
    }
  );

  it('cannot pass when every deployment is pending', () => {
    writeFileSync(
      resolve(root, 'deployment-urls.json'),
      JSON.stringify({ streaming: 'PENDING_DEPLOYMENT' })
    );
    const result = run('verify-langgraph-deployments.ts');
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/no .*deployments/i);
    expect(result.stdout).not.toContain('fetch ');
  });

  it('checks health once per deployment with no graph requests by default', () => {
    const result = run('verify-langgraph-deployments.ts');
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.match(/^fetch .+$/gm)).toEqual(
      [...new Set(Object.values(urls))].map((url) => 'fetch ' + url + '/ok')
    );
  });

  it('checks every URL key with its deployed graph name', () => {
    const result = run('verify-langgraph-deployments.ts', '--smoke');
    expect(result.status, result.stderr).toBe(0);
    const ids = Array.from(
      result.stdout.matchAll(/^assistant (.+)$/gm),
      (match) => match[1]
    );
    const expected = Object.keys(urls).map((key) =>
      Object.hasOwn(graphs, key)
        ? key
        : capabilities.find(
            (cap) => cap.product === 'deep-agents' && cap.topic === key
          )?.graphName
    );
    expect(ids).toEqual(expected);
    for (const id of ids) expect(Object.hasOwn(graphs, id), id).toBe(true);
  });

  it('limits a selected smoke run to that capability', () => {
    const result = run(
      'verify-langgraph-deployments.ts',
      '--capability',
      'planning',
      '--smoke'
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.match(/^assistant .+$/gm)).toEqual([
      'assistant da-planning',
    ]);
  });
});

describe('Angular environment writer', () => {
  it('uses each deep agent’s own URL key to decide whether to generate it', () => {
    writeFileSync(
      resolve(root, 'deployment-urls.json'),
      JSON.stringify({
        planning: urls.planning,
        filesystem: 'PENDING_DEPLOYMENT',
        skills: 'https://placeholder.invalid',
      })
    );
    const dir = resolve(
      root,
      'cockpit/deep-agents/planning/angular/src/environments'
    );
    mkdirSync(dir, { recursive: true });
    const result = run('update-angular-environments.ts');
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(resolve(dir, 'environment.ts'), 'utf8')).toContain(
      "streamingAssistantId: 'da-planning'"
    );
  });

  it('generates every configured example with its registered assistant behind the proxy', () => {
    const examples = capabilities
      .filter(
        ({ product, graphName }) =>
          product === 'chat' ||
          product === 'deep-agents' ||
          (product === 'langgraph' &&
            graphName &&
            Object.hasOwn(urls, graphName))
      )
      .map(({ product, topic, graphName }) => {
        const file = `cockpit/${product}/${topic}/angular/src/environments/environment.ts`;
        mkdirSync(dirname(resolve(root, file)), { recursive: true });
        return { file, graphName };
      });
    const result = run('update-angular-environments.ts');
    expect(result.status, result.stderr).toBe(0);
    expect.soft(result.stdout).not.toContain('skipped');
    for (const { file, graphName } of examples) {
      const content = readFileSync(resolve(root, file), 'utf8');
      expect.soft(content, file).toContain("langGraphApiUrl: '/api'");
      expect.soft(content, file).toContain(`AssistantId: '${graphName}'`);
      expect
        .soft(content, file)
        .toBe(readFileSync(resolve(repo, file), 'utf8'));
    }
  });
});
