import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deriveCockpitCaps, selectCockpitCaps } from './cockpit-matrix.mjs';
import { reactCockpitConfiguration } from './react-cockpit/configuration.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Every example on disk: its product, topic and the frontends that have an e2e target. */
const examples = readdirSync(join(root, 'cockpit'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap(({ name: product }) =>
    readdirSync(join(root, 'cockpit', product), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map(({ name: topic }) => ({ product, topic }))
  )
  .map(({ product, topic }) => {
    const project = (part) => {
      const file = join(root, 'cockpit', product, topic, part, 'project.json');
      return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
    };
    return {
      product,
      topic,
      python: project('python')?.name,
      react: project('react')?.name,
      frontends: ['angular', 'react']
        .map(project)
        .filter((entry) => entry?.targets?.e2e)
        .map((entry) => entry.name),
    };
  });

test('a backend change selects exactly the frontends that run on it', () => {
  const caps = deriveCockpitCaps(root);
  const backed = examples.filter(({ python, frontends }) => python && frontends.length);
  assert.ok(backed.length > 30, `found only ${backed.length} backed examples`);
  for (const { product, topic, python, frontends } of backed) {
    const selected = selectCockpitCaps(caps, new Set([python]), { fullFleet: false });
    assert.deepEqual(selected.map((cap) => cap.angular).sort(), frontends.sort(), python);
    for (const cap of selected)
      assert.equal(cap.python, `cockpit/${product}/${topic}/python`, cap.angular);
  }
});

test('the website registry lists exactly the frontends CI tests', () => {
  const frontends = JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        'const module = await import("./libs/cockpit-registry/src/lib/capability-registry.ts"); console.log(JSON.stringify((module.default ?? module).getCockpitFrontends()));',
      ],
      {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, TSX_TSCONFIG_PATH: 'tsconfig.base.json' },
      }
    )
  );
  assert.deepEqual(
    frontends.map((frontend) => frontend.project).sort(),
    deriveCockpitCaps(root).map((cap) => cap.angular).sort()
  );
  for (const { frontend, project, port, runtimePath } of frontends) {
    if (frontend !== 'react') continue;
    const configuration = reactCockpitConfiguration(
      project.replace(/^cockpit-(langgraph-)?/, '').replace(/-react$/, '')
    );
    assert.equal(configuration.port, port, project);
    assert.equal(configuration.base, `/${runtimePath}/`, project);
  }
});

test('every React example is served from its own directory, route and port', () => {
  const configurations = examples
    .filter(({ react }) => react)
    .map(({ product, topic, react }) => {
      const key = product === 'langgraph' ? topic : `${product}-${topic}`;
      const configuration = reactCockpitConfiguration(key);
      assert.equal(configuration.project, react);
      assert.equal(configuration.appPath, `cockpit/${product}/${topic}/react`);
      assert.equal(configuration.base, `/${product}/${topic}/react/`);
      assert.ok(Object.isFrozen(configuration), key);
      for (const unsafe of [`${product}/${topic}`, `../${key}`, `${key}/../other`, `${key}-extra`])
        assert.throws(
          () => reactCockpitConfiguration(unsafe),
          /Unsupported React cockpit topic/
        );
      return configuration;
    });
  assert.ok(configurations.length > 30, `found only ${configurations.length} React examples`);
  assert.equal(
    new Set(configurations.map(({ port }) => port)).size,
    configurations.length,
    'ports are unique'
  );
  assert.equal(reactCockpitConfiguration().topic, 'streaming');
});

test('CI discovers both streaming frontends and attributes their shared backend', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'cockpit-frontends-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const frontend of ['angular', 'react', 'python']) {
    const directory = join(root, 'cockpit/langgraph/streaming', frontend);
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, 'project.json'),
      JSON.stringify({
        name: `cockpit-langgraph-streaming-${frontend}`,
        targets: frontend === 'python' ? {} : { e2e: {} },
      })
    );
  }
  const caps = deriveCockpitCaps(root);
  assert.deepEqual(
    caps.map((cap) => cap.angular),
    ['cockpit-langgraph-streaming-angular', 'cockpit-langgraph-streaming-react']
  );
  assert.ok(
    caps.every((cap) => cap.python === 'cockpit/langgraph/streaming/python')
  );
  assert.deepEqual(
    selectCockpitCaps(caps, new Set(['cockpit-langgraph-streaming-python']), {
      fullFleet: false,
    }),
    caps
  );
  assert.deepEqual(
    selectCockpitCaps(caps, new Set(['cockpit-langgraph-streaming-react']), {
      fullFleet: false,
    }),
    [caps[1]]
  );
});

test('aimock-backed React e2e setups match their closed configuration backends', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(`${dir}/${entry.name}`) : entry.name === 'global-setup-impl.ts' && dir.endsWith('/react/e2e') ? [`${dir}/${entry.name}`] : []);
  const setups = walk('cockpit');
  assert.ok(setups.length > 0);
  for (const file of setups) {
    const call = /reactAimock(AgUi|Mastra)?GlobalSetup\(\{ example: '([^']+)', port: (\d+) \}\)/.exec(readFileSync(file, 'utf8'));
    assert.ok(call, `${file} uses a reactAimock*GlobalSetup`);
    const [, flavor, example, port] = call;
    const serve = /serve\.mjs ([a-z0-9-]+)/.exec(readFileSync(file.replace('global-setup-impl.ts', 'playwright.config.ts'), 'utf8'))[1];
    const configuration = reactCockpitConfiguration(serve);
    assert.equal(configuration.port, Number(port), file);
    const shared = { python: `cockpit/${example}/python`, fixtures: `cockpit/${example}/angular/e2e/fixtures` };
    if (flavor === 'Mastra')
      assert.deepEqual(configuration.backend, {
        kind: 'aimock-mastra', service: 'deployments/ag-ui-mastra', fixtures: shared.fixtures,
        backendPort: Number(port) + 1000, aimockPort: Number(port) + 2000,
        agentPath: '/agent/mastra', publicAgentPath: '/agent', headers: { 'x-internal-token': 'dev-local-token' },
      }, file);
    else if (flavor === 'AgUi') {
      const { aimockPort, agentPath, ...rest } = configuration.backend;
      assert.deepEqual(rest, { kind: 'aimock-ag-ui', ...shared, backendPort: Number(port) + 1000 }, file);
      if (aimockPort !== undefined) assert.equal(aimockPort, Number(port) + 2000, file);
      assert.match(agentPath, /^\/agent(\/[a-z]+)?$/, file);
    } else
      assert.deepEqual(configuration.backend, { kind: 'aimock-langgraph', ...shared, langgraphPort: Number(port) + 1000 }, file);
    assert.ok(existsSync(configuration.backend.fixtures), configuration.backend.fixtures);
  }
});
