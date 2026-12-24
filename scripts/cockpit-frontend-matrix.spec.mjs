import assert from 'node:assert/strict';

test('A2UI backend selects exactly the canonical Angular and registered native React frontend', () => {
  const selected = selectCockpitCaps(deriveCockpitCaps(), new Set(['cockpit-chat-a2ui-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-chat-a2ui-angular', 'cockpit-chat-a2ui-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/chat/a2ui/python' && cap.pythonName === 'cockpit-chat-a2ui-python'));
});

test('MAF backend changes select exactly its canonical Angular and bounded React frontends', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-runtimes-microsoft-agent-framework-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-runtimes-microsoft-agent-framework-angular', 'cockpit-runtimes-microsoft-agent-framework-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/runtimes/microsoft-agent-framework/python'));
});
test('Strands backend changes select exactly its canonical Angular and bounded React frontends', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-runtimes-aws-strands-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-runtimes-aws-strands-angular', 'cockpit-runtimes-aws-strands-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/runtimes/aws-strands/python'));
});
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deriveCockpitCaps, selectCockpitCaps } from './cockpit-matrix.mjs';
test('Debug backend selects both registered frontends and their exact shared Python owner', () => {
  const selected = selectCockpitCaps(deriveCockpitCaps(), new Set(['cockpit-chat-debug-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-chat-debug-angular', 'cockpit-chat-debug-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/chat/debug/python' && cap.pythonName === 'cockpit-chat-debug-python'));
});
test('Memory backend changes select its two actual registered frontends and exact shared backend', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-deep-agents-memory-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-deep-agents-memory-angular', 'cockpit-deep-agents-memory-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/deep-agents/memory/python' && cap.pythonName === 'cockpit-deep-agents-memory-python'));
  const registry = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', 'const module = await import("./libs/cockpit-registry/src/lib/capability-registry.ts"); const registry = module.default ?? module; console.log(JSON.stringify({ frontends: registry.getCockpitFrontends(), capability: registry.capabilities.find(cap => cap.id === "da-memory") }));'], { cwd: root, encoding: 'utf8', env: { ...process.env, TSX_TSCONFIG_PATH: 'tsconfig.base.json' } }));
  assert.deepEqual(registry.frontends.map(frontend => frontend.project).sort(), deriveCockpitCaps(root).map(cap => cap.angular).sort());
  assert.deepEqual(registry.frontends.filter(frontend => frontend.product === 'deep-agents' && frontend.topic === 'memory'), [
    { frontend: 'angular', project: 'cockpit-deep-agents-memory-angular', port: 4313, product: 'deep-agents', topic: 'memory', runtimePath: 'deep-agents/memory', buildOutput: 'dist/cockpit/deep-agents/memory/angular' },
    { frontend: 'react', project: 'cockpit-deep-agents-memory-react', port: 4632, product: 'deep-agents', topic: 'memory', runtimePath: 'deep-agents/memory/react', buildOutput: 'dist/cockpit/deep-agents/memory/react' },
  ]);
  assert.equal(registry.capability.pythonDir, 'cockpit/deep-agents/memory/python');
  assert.equal(registry.capability.pythonPort, 5313);
  assert.equal(registry.capability.graphName, 'da-memory');
});
test('Memory owns exact closed native root metadata without changing ordinary LangGraph Memory', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  const config = reactCockpitConfiguration('deep-agents-memory');
  assert.deepEqual(config, { topic: 'memory', library: 'deep-agents', adapter: 'langgraph', appPath: 'cockpit/deep-agents/memory/react', base: '/deep-agents/memory/react/', port: 4632, project: 'cockpit-deep-agents-memory-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/deep-agents/memory/python',
      fixtures: 'cockpit/deep-agents/memory/angular/e2e/fixtures', langgraphPort: 5632,
    },
  });
  assert.equal(Object.isFrozen(config), true);
  assert.equal(reactCockpitConfiguration('memory').appPath, 'cockpit/langgraph/memory/react');
});
test('Planning backend changes select exactly both canonical frontends', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-deep-agents-planning-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-deep-agents-planning-angular', 'cockpit-deep-agents-planning-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/deep-agents/planning/python'));
});
test('Skills owns an exact closed native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  for (const [topic, port] of [['skills', 4631]]) {
    const configuration = reactCockpitConfiguration(`deep-agents-${topic}`);
    assert.deepEqual(configuration, {
      topic, library: 'deep-agents', adapter: 'langgraph', appPath: `cockpit/deep-agents/${topic}/react`,
      base: `/deep-agents/${topic}/react/`, port, project: `cockpit-deep-agents-${topic}-react`,
      backend: {
        kind: 'aimock-langgraph', python: `cockpit/deep-agents/${topic}/python`,
        fixtures: `cockpit/deep-agents/${topic}/angular/e2e/fixtures`, langgraphPort: port + 1000,
      },
    });
    assert.ok(Object.isFrozen(configuration));
    for (const key of [topic, `deep-agents/${topic}`, `../deep-agents-${topic}`, `deep-agents-${topic}/../../foreign`])
      assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
  }
});
test('Planning owns an exact closed native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('deep-agents-planning'), {
    topic: 'planning', library: 'deep-agents', adapter: 'langgraph', appPath: 'cockpit/deep-agents/planning/react',
    base: '/deep-agents/planning/react/', port: 4628, project: 'cockpit-deep-agents-planning-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/deep-agents/planning/python',
      fixtures: 'cockpit/deep-agents/planning/angular/e2e/fixtures', langgraphPort: 5628,
    },
  });
  for (const key of ['planning', 'deep-agents/planning', '../deep-agents-planning', 'deep-agents-planning/../memory'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('Subagents backend changes select exactly both canonical frontends', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-deep-agents-subagents-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-deep-agents-subagents-angular', 'cockpit-deep-agents-subagents-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/deep-agents/subagents/python'));
});
test('Subagents owns an exact closed native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('deep-agents-subagents'), {
    topic: 'subagents', library: 'deep-agents', adapter: 'langgraph', appPath: 'cockpit/deep-agents/subagents/react',
    base: '/deep-agents/subagents/react/', port: 4630, project: 'cockpit-deep-agents-subagents-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/deep-agents/subagents/python',
      fixtures: 'cockpit/deep-agents/subagents/angular/e2e/fixtures', langgraphPort: 5630,
    },
  });
  for (const key of ['subagents', 'deep-agents/subagents', '../deep-agents-subagents', 'deep-agents-subagents/../memory'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('Filesystem backend changes select exactly both canonical frontends', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-deep-agents-filesystem-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-deep-agents-filesystem-angular', 'cockpit-deep-agents-filesystem-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/deep-agents/filesystem/python'));
});
test('Filesystem owns an exact closed native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('deep-agents-filesystem'), {
    topic: 'filesystem', library: 'deep-agents', adapter: 'langgraph', appPath: 'cockpit/deep-agents/filesystem/react',
    base: '/deep-agents/filesystem/react/', port: 4629, project: 'cockpit-deep-agents-filesystem-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/deep-agents/filesystem/python',
      fixtures: 'cockpit/deep-agents/filesystem/angular/e2e/fixtures', langgraphPort: 5629,
    },
  });
  for (const key of ['filesystem', 'deep-agents/filesystem', '../deep-agents-filesystem', 'deep-agents-filesystem/../memory'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('Generative UI backend changes select both canonical frontends registered by the website', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-chat-generative-ui-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-chat-generative-ui-angular', 'cockpit-chat-generative-ui-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/chat/generative-ui/python'));
  const frontends = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', 'const module = await import("./libs/cockpit-registry/src/lib/capability-registry.ts"); console.log(JSON.stringify((module.default ?? module).getCockpitFrontends()));'], { cwd: root, encoding: 'utf8', env: { ...process.env, TSX_TSCONFIG_PATH: 'tsconfig.base.json' } }));
  assert.deepEqual(frontends.map(frontend => frontend.project).sort(), deriveCockpitCaps(root).map(cap => cap.angular).sort());
  assert.deepEqual(frontends.filter(frontend => frontend.project.startsWith('cockpit-chat-generative-ui-')).map(frontend => frontend.project).sort(), selected.map(cap => cap.angular).sort());
});
test('Timeline backend changes select both canonical frontends registered by the website', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-chat-timeline-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-chat-timeline-angular', 'cockpit-chat-timeline-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/chat/timeline/python'));
  const frontends = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', 'const module = await import("./libs/cockpit-registry/src/lib/capability-registry.ts"); console.log(JSON.stringify((module.default ?? module).getCockpitFrontends()));'], { cwd: root, encoding: 'utf8', env: { ...process.env, TSX_TSCONFIG_PATH: 'tsconfig.base.json' } }));
  assert.deepEqual(frontends.map(frontend => frontend.project).sort(), deriveCockpitCaps(root).map(cap => cap.angular).sort());
  assert.deepEqual(frontends.filter(frontend => frontend.project.startsWith('cockpit-chat-timeline-')).map(frontend => frontend.project).sort(), selected.map(cap => cap.angular).sort());
});
test('Chat Timeline owns an exact native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('chat-timeline'), {
    topic: 'timeline', library: 'chat', adapter: 'langgraph', appPath: 'cockpit/chat/timeline/react',
    base: '/chat/timeline/react/', port: 4626, project: 'cockpit-chat-timeline-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/chat/timeline/python',
      fixtures: 'cockpit/chat/timeline/angular/e2e/fixtures', langgraphPort: 5626,
    },
  });
  for (const key of ['timeline', 'chat/timeline', '../chat-timeline'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
  assert.equal(reactCockpitConfiguration('client-tools').appPath, 'cockpit/langgraph/client-tools/react');
});
test('Threads backend changes select both canonical frontends registered by the website', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-chat-threads-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-chat-threads-angular', 'cockpit-chat-threads-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/chat/threads/python'));
  const frontends = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', 'const module = await import("./libs/cockpit-registry/src/lib/capability-registry.ts"); console.log(JSON.stringify((module.default ?? module).getCockpitFrontends()));'], { cwd: root, encoding: 'utf8', env: { ...process.env, TSX_TSCONFIG_PATH: 'tsconfig.base.json' } }));
  assert.deepEqual(frontends.map(frontend => frontend.project).sort(), deriveCockpitCaps(root).map(cap => cap.angular).sort());
  assert.deepEqual(frontends.filter(frontend => frontend.project.startsWith('cockpit-chat-threads-')).map(frontend => frontend.project).sort(), selected.map(cap => cap.angular).sort());
});
test('Chat Threads owns an exact native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('chat-threads'), {
    topic: 'threads', library: 'chat', adapter: 'langgraph', appPath: 'cockpit/chat/threads/react',
    base: '/chat/threads/react/', port: 4625, project: 'cockpit-chat-threads-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/chat/threads/python',
      fixtures: 'cockpit/chat/threads/angular/e2e/fixtures', langgraphPort: 5625,
    },
  });
  for (const key of ['threads', 'chat/threads', '../chat-threads'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
  assert.equal(reactCockpitConfiguration('client-tools').appPath, 'cockpit/langgraph/client-tools/react');
});
test('Chat Subagents owns an exact native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('chat-subagents'), {
    topic: 'subagents', library: 'chat', adapter: 'langgraph', appPath: 'cockpit/chat/subagents/react',
    base: '/chat/subagents/react/', port: 4624, project: 'cockpit-chat-subagents-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/chat/subagents/python',
      fixtures: 'cockpit/chat/subagents/angular/e2e/fixtures', langgraphPort: 5624,
    },
  });
  for (const key of ['subagents', 'chat/subagents', '../chat-subagents'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
  assert.equal(reactCockpitConfiguration('client-tools').appPath, 'cockpit/langgraph/client-tools/react');
});
test('Chat Tool Calls owns an exact native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('chat-tool-calls'), {
    topic: 'tool-calls', library: 'chat', adapter: 'langgraph', appPath: 'cockpit/chat/tool-calls/react',
    base: '/chat/tool-calls/react/', port: 4623, project: 'cockpit-chat-tool-calls-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/chat/tool-calls/python',
      fixtures: 'cockpit/chat/tool-calls/angular/e2e/fixtures', langgraphPort: 5623,
    },
  });
  for (const key of ['tool-calls', 'chat/tool-calls', '../chat-tool-calls'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
  assert.equal(reactCockpitConfiguration('client-tools').appPath, 'cockpit/langgraph/client-tools/react');
});
test('Chat Interrupts owns an explicit native React identity separate from LangGraph', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('chat-interrupts'), {
    topic: 'interrupts', library: 'chat', adapter: 'langgraph', appPath: 'cockpit/chat/interrupts/react',
    base: '/chat/interrupts/react/', port: 4622, project: 'cockpit-chat-interrupts-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/chat/interrupts/python',
      fixtures: 'cockpit/chat/interrupts/angular/e2e/fixtures', langgraphPort: 5622,
    },
  });
  assert.equal(reactCockpitConfiguration('interrupts').appPath, 'cockpit/langgraph/interrupts/react');
  for (const key of ['chat/interrupts', '../chat-interrupts'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('Chat Input owns a closed native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('chat-input'), {
    topic: 'input', adapter: 'langgraph', appPath: 'cockpit/chat/input/react',
    base: '/chat/input/react/', port: 4621, project: 'cockpit-chat-input-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/chat/input/python',
      fixtures: 'cockpit/chat/input/angular/e2e/fixtures', langgraphPort: 5621,
    },
  });
  for (const key of ['input', 'chat/input', '../chat-input'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('Chat Messages owns a closed native React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('chat-messages'), {
    topic: 'messages', adapter: 'langgraph', appPath: 'cockpit/chat/messages/react',
    base: '/chat/messages/react/', port: 4620, project: 'cockpit-chat-messages-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/chat/messages/python',
      fixtures: 'cockpit/chat/messages/angular/e2e/fixtures', langgraphPort: 5620,
    },
  });
  for (const key of ['messages', 'chat/messages', '../chat-messages'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('Computed Functions owns a closed static React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('render-computed-functions'), {
    topic: 'computed-functions', adapter: 'none',
    appPath: 'cockpit/render/computed-functions/react',
    base: '/render/computed-functions/react/', port: 4619,
    project: 'cockpit-render-computed-functions-react',
  });
  for (const key of ['computed-functions', 'render/computed-functions', '../render-computed-functions'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});

test('Element Rendering has a closed local nineteenth React identity', async () => {
  const { reactCockpitConfiguration } = await import(
    './react-cockpit/configuration.mjs'
  );
  assert.deepEqual(reactCockpitConfiguration('render-element-rendering'), {
    topic: 'element-rendering',
    adapter: 'none',
    appPath: 'cockpit/render/element-rendering/react',
    base: '/render/element-rendering/react/',
    port: 4618,
    project: 'cockpit-render-element-rendering-react',
  });
  for (const key of [
    'element-rendering',
    'render/element-rendering',
    '../render-element-rendering',
  ])
    assert.throws(
      () => reactCockpitConfiguration(key),
      /Unsupported React cockpit topic/
    );
});
test('Registry has a closed local eighteenth React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('render-registry'), {
    topic: 'registry', adapter: 'none', appPath: 'cockpit/render/registry/react',
    base: '/render/registry/react/', port: 4617, project: 'cockpit-render-registry-react',
  });
  for (const key of ['registry', 'render/registry', '../render-registry'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('Repeat Loops has a closed local seventeenth React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('render-repeat-loops'), {
    topic: 'repeat-loops', adapter: 'none', appPath: 'cockpit/render/repeat-loops/react',
    base: '/render/repeat-loops/react/', port: 4616, project: 'cockpit-render-repeat-loops-react',
  });
  for (const key of ['repeat-loops', 'render/repeat-loops', '../render-repeat-loops'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('State Management has a closed local sixteenth React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('render-state-management'), {
    topic: 'state-management', adapter: 'none',
    appPath: 'cockpit/render/state-management/react',
    base: '/render/state-management/react/', port: 4615,
    project: 'cockpit-render-state-management-react',
  });
  for (const key of ['state-management', 'render/state-management', '../render-state-management'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('Spec Rendering has a closed local fifteenth React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('render-spec-rendering'), {
    topic: 'spec-rendering', adapter: 'none',
    appPath: 'cockpit/render/spec-rendering/react',
    base: '/render/spec-rendering/react/', port: 4614,
    project: 'cockpit-render-spec-rendering-react',
  });
  for (const key of ['spec-rendering', 'render/spec-rendering', '../render-spec-rendering'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});
test('Subagents has a closed fourteenth React identity', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('ag-ui-subagents'), { topic: 'subagents', adapter: 'ag-ui', appPath: 'cockpit/ag-ui/subagents/react', base: '/ag-ui/subagents/react/', port: 4613, project: 'cockpit-ag-ui-subagents-react', backend: {'kind': 'aimock-ag-ui', 'python': 'cockpit/ag-ui/subagents/python', 'fixtures': 'cockpit/ag-ui/subagents/angular/e2e/fixtures', 'backendPort': 5613, 'aimockPort': 6613, 'agentPath': '/agent'} });
  for (const key of ['subagents', 'ag-ui/subagents', '../ag-ui-subagents']) assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});

test('JSON Render has a closed thirteenth React identity and all routes remain unique',async()=>{
  const {reactCockpitConfiguration}=await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('ag-ui-json-render'),{
    topic:'json-render',adapter:'ag-ui',appPath:'cockpit/ag-ui/json-render/react',base:'/ag-ui/json-render/react/',port:4612,project:'cockpit-ag-ui-json-render-react', backend: {'kind': 'aimock-ag-ui', 'python': 'cockpit/ag-ui/json-render/python', 'fixtures': 'cockpit/ag-ui/json-render/angular/e2e/fixtures', 'backendPort': 5612, 'aimockPort': 6612, 'agentPath': '/agent'},
  });
  const configurations=['streaming','interrupts','memory','client-tools','persistence','durable-execution','subgraphs','time-travel','deployment-runtime','ag-ui-streaming','ag-ui-interrupts','ag-ui-tool-views','ag-ui-json-render','ag-ui-subagents'].map(reactCockpitConfiguration);
  for(const field of ['appPath','base','port','project'])assert.equal(new Set(configurations.map(configuration=>configuration[field])).size,14);
  for(const key of ['json-render','ag-ui/json-render','../ag-ui-json-render'])assert.throws(()=>reactCockpitConfiguration(key),/Unsupported React cockpit topic/);
});

test('AG-UI Tool Views has a closed twelfth identity with no overlapping runtime', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('ag-ui-tool-views'), {
    topic: 'tool-views', adapter: 'ag-ui', appPath: 'cockpit/ag-ui/tool-views/react',
    base: '/ag-ui/tool-views/react/', port: 4611, project: 'cockpit-ag-ui-tool-views-react', backend: {'kind': 'aimock-ag-ui', 'python': 'cockpit/ag-ui/tool-views/python', 'fixtures': 'cockpit/ag-ui/tool-views/angular/e2e/fixtures', 'backendPort': 5611, 'aimockPort': 6611, 'agentPath': '/agent'},
  });
  const configurations = [
    'streaming', 'interrupts', 'memory', 'client-tools', 'persistence',
    'durable-execution', 'subgraphs', 'time-travel', 'deployment-runtime',
    'ag-ui-streaming', 'ag-ui-interrupts', 'ag-ui-tool-views',
  ].map(reactCockpitConfiguration);
  for (const field of ['appPath', 'base', 'port', 'project'])
    assert.equal(new Set(configurations.map(configuration => configuration[field])).size, 12);
  for (const key of ['ag-ui/tool-views', '../ag-ui-tool-views', 'tool-views'])
    assert.throws(() => reactCockpitConfiguration(key), /Unsupported React cockpit topic/);
});

test('AG-UI Streaming has a closed React identity distinct from LangGraph Streaming', async () => {
  const { reactCockpitConfiguration } = await import(
    './react-cockpit/configuration.mjs'
  );
  assert.deepEqual(reactCockpitConfiguration('ag-ui-streaming'), {
    topic: 'streaming',
    adapter: 'ag-ui',
    appPath: 'cockpit/ag-ui/streaming/react',
    base: '/ag-ui/streaming/react/',
    port: 4609,
    project: 'cockpit-ag-ui-streaming-react', backend: {'kind': 'aimock-ag-ui', 'python': 'cockpit/ag-ui/streaming/python', 'fixtures': 'cockpit/ag-ui/streaming/angular/e2e/fixtures', 'backendPort': 5609, 'aimockPort': 6609, 'agentPath': '/agent'},
  });
  assert.equal(
    reactCockpitConfiguration('streaming').appPath,
    'cockpit/langgraph/streaming/react'
  );
  for (const key of [
    'ag-ui/streaming',
    'ag-ui/interrupts',
    '../ag-ui-streaming',
  ])
    assert.throws(
      () => reactCockpitConfiguration(key),
      /Unsupported React cockpit topic/
    );
});

test('AG-UI Interrupts has a closed identity and all eleven React previews remain unique', async () => {
  const { reactCockpitConfiguration } = await import(
    './react-cockpit/configuration.mjs'
  );
  assert.deepEqual(reactCockpitConfiguration('ag-ui-interrupts'), {
    topic: 'interrupts',
    adapter: 'ag-ui',
    appPath: 'cockpit/ag-ui/interrupts/react',
    base: '/ag-ui/interrupts/react/',
    port: 4610,
    project: 'cockpit-ag-ui-interrupts-react', backend: {'kind': 'aimock-ag-ui', 'python': 'cockpit/ag-ui/interrupts/python', 'fixtures': 'cockpit/ag-ui/interrupts/angular/e2e/fixtures', 'backendPort': 5610, 'aimockPort': 6610, 'agentPath': '/agent/native'},
  });
  assert.equal(
    reactCockpitConfiguration('interrupts').appPath,
    'cockpit/langgraph/interrupts/react'
  );
  const configurations = [
    'streaming',
    'interrupts',
    'memory',
    'client-tools',
    'persistence',
    'durable-execution',
    'subgraphs',
    'time-travel',
    'deployment-runtime',
    'ag-ui-streaming',
    'ag-ui-interrupts',
  ].map(reactCockpitConfiguration);
  for (const field of ['appPath', 'base', 'port', 'project'])
    assert.equal(
      new Set(configurations.map((configuration) => configuration[field])).size,
      11
    );
  for (const key of [
    'ag-ui/interrupts',
    '../ag-ui-interrupts',
    'ag-ui-unknown',
  ])
    assert.throws(
      () => reactCockpitConfiguration(key),
      /Unsupported React cockpit topic/
    );
});

test('React cockpit configuration accepts only the ten authored topics', async () => {
  const { reactCockpitConfiguration } = await import(
    './react-cockpit/configuration.mjs'
  );
  assert.equal(reactCockpitConfiguration().topic, 'streaming');
  assert.equal(reactCockpitConfiguration().port, 4600);
  assert.deepEqual(reactCockpitConfiguration('deployment-runtime'), {
    topic: 'deployment-runtime',
    appPath: 'cockpit/langgraph/deployment-runtime/react',
    base: '/langgraph/deployment-runtime/react/',
    port: 4608,
    project: 'cockpit-langgraph-deployment-runtime-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/langgraph/deployment-runtime/python',
      fixtures: 'cockpit/langgraph/deployment-runtime/angular/e2e/fixtures', langgraphPort: 5608,
    },
  });
  assert.deepEqual(reactCockpitConfiguration('time-travel'), {
    topic: 'time-travel',
    appPath: 'cockpit/langgraph/time-travel/react',
    base: '/langgraph/time-travel/react/',
    port: 4607,
    project: 'cockpit-langgraph-time-travel-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/langgraph/time-travel/python',
      fixtures: 'cockpit/langgraph/time-travel/angular/e2e/fixtures', langgraphPort: 5607,
    },
  });
  assert.deepEqual(reactCockpitConfiguration('subgraphs'), {
    topic: 'subgraphs',
    appPath: 'cockpit/langgraph/subgraphs/react',
    base: '/langgraph/subgraphs/react/',
    port: 4606,
    project: 'cockpit-langgraph-subgraphs-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/langgraph/subgraphs/python',
      fixtures: 'cockpit/langgraph/subgraphs/angular/e2e/fixtures', langgraphPort: 5606,
    },
  });
  assert.deepEqual(reactCockpitConfiguration('durable-execution'), {
    topic: 'durable-execution',
    appPath: 'cockpit/langgraph/durable-execution/react',
    base: '/langgraph/durable-execution/react/',
    port: 4605,
    project: 'cockpit-langgraph-durable-execution-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/langgraph/durable-execution/python',
      fixtures: 'cockpit/langgraph/durable-execution/angular/e2e/fixtures', langgraphPort: 5605,
    },
  });
  assert.deepEqual(reactCockpitConfiguration('persistence'), {
    topic: 'persistence',
    appPath: 'cockpit/langgraph/persistence/react',
    base: '/langgraph/persistence/react/',
    port: 4604,
    project: 'cockpit-langgraph-persistence-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/langgraph/persistence/python',
      fixtures: 'cockpit/langgraph/persistence/angular/e2e/fixtures', langgraphPort: 5604,
    },
  });
  assert.deepEqual(reactCockpitConfiguration('interrupts'), {
    topic: 'interrupts',
    appPath: 'cockpit/langgraph/interrupts/react',
    base: '/langgraph/interrupts/react/',
    port: 4601,
    project: 'cockpit-langgraph-interrupts-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/langgraph/interrupts/python',
      fixtures: 'cockpit/langgraph/interrupts/angular/e2e/fixtures', langgraphPort: 5601,
    },
  });
  assert.deepEqual(reactCockpitConfiguration('memory'), {
    topic: 'memory',
    appPath: 'cockpit/langgraph/memory/react',
    base: '/langgraph/memory/react/',
    port: 4602,
    project: 'cockpit-langgraph-memory-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/langgraph/memory/python',
      fixtures: 'cockpit/langgraph/memory/angular/e2e/fixtures', langgraphPort: 5602,
    },
  });
  assert.deepEqual(reactCockpitConfiguration('client-tools'), {
    topic: 'client-tools',
    appPath: 'cockpit/langgraph/client-tools/react',
    base: '/langgraph/client-tools/react/',
    port: 4603,
    project: 'cockpit-langgraph-client-tools-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/langgraph/client-tools/python',
      fixtures: 'cockpit/langgraph/client-tools/angular/e2e/fixtures', langgraphPort: 5603,
    },
  });
  assert.deepEqual(reactCockpitConfiguration('decisions'), {
    topic: 'decisions',
    appPath: 'cockpit/langgraph/decisions/react',
    base: '/langgraph/decisions/react/',
    port: 4633,
    project: 'cockpit-langgraph-decisions-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/langgraph/decisions/python',
      fixtures: 'cockpit/langgraph/decisions/angular/e2e/fixtures', langgraphPort: 5633,
    },
  });
  for (const topic of [
    'unknown',
    '../streaming',
    '/tmp',
    '',
    'streaming/react',
  ])
    assert.throws(
      () => reactCockpitConfiguration(topic),
      /Unsupported React cockpit topic/
    );
});

test('CI discovers native React previews across protocols with their own Python backends', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'cockpit-react-topics-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // All writes in this test target this isolated temporary root.
  for (const topic of ['planning', 'filesystem', 'subagents', 'skills']) for (const frontend of ['react', 'python']) {
    const directory = join(root, 'cockpit/deep-agents', topic, frontend);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'project.json'), JSON.stringify({
      name: `cockpit-deep-agents-${topic}-${frontend}`,
      targets: frontend === 'python' ? {} : { e2e: {} },
    }));
  }
  for (const topic of [
    'streaming',
    'interrupts',
    'memory',
    'client-tools',
    'persistence',
    'durable-execution',
    'subgraphs',
    'time-travel',
    'deployment-runtime',
    'decisions',
  ]) {
    for (const frontend of ['angular', 'react', 'python']) {
      const directory = join(root, 'cockpit/langgraph', topic, frontend);
      mkdirSync(directory, { recursive: true });
      writeFileSync(
        join(directory, 'project.json'),
        JSON.stringify({
          name: `cockpit-langgraph-${topic}-${frontend}`,
          targets: frontend === 'python' ? {} : { e2e: {} },
        })
      );
    }
  }
  for (const topic of ['streaming', 'interrupts', 'tool-views','json-render','subagents']) for (const frontend of ['angular', 'react', 'python']) {
    const directory = join(root, 'cockpit/ag-ui', topic, frontend);
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, 'project.json'),
      JSON.stringify({
        name: `cockpit-ag-ui-${topic}-${frontend}`,
        targets: frontend === 'python' ? {} : { e2e: {} },
      })
    );
  }
  const caps = deriveCockpitCaps(root);
  assert.equal(caps.length, 34);
  const agUi = selectCockpitCaps(
    caps,
    new Set(['cockpit-ag-ui-streaming-python']),
    { fullFleet: false }
  );
  assert.equal(agUi.length, 2);
  assert.ok(
    agUi.every((cap) => cap.python === 'cockpit/ag-ui/streaming/python')
  );
  assert.ok(
    agUi.some((cap) => cap.angular === 'cockpit-ag-ui-streaming-react')
  );
  const interrupts = selectCockpitCaps(caps, new Set(['cockpit-ag-ui-interrupts-python']), { fullFleet: false });
  assert.equal(interrupts.length, 2);
  assert.ok(interrupts.every(cap => cap.python === 'cockpit/ag-ui/interrupts/python'));
  assert.ok(interrupts.some(cap => cap.angular === 'cockpit-ag-ui-interrupts-react'));
  const toolViews = selectCockpitCaps(caps, new Set(['cockpit-ag-ui-tool-views-python']), { fullFleet: false });
  assert.equal(toolViews.length, 2);
  assert.ok(toolViews.every(cap => cap.python === 'cockpit/ag-ui/tool-views/python'));
  assert.ok(toolViews.some(cap => cap.angular === 'cockpit-ag-ui-tool-views-react'));
  const jsonRender=selectCockpitCaps(caps,new Set(['cockpit-ag-ui-json-render-python']),{fullFleet:false});
  assert.equal(jsonRender.length,2);
  assert.ok(jsonRender.every(cap=>cap.python==='cockpit/ag-ui/json-render/python'));
  assert.ok(jsonRender.some(cap=>cap.angular==='cockpit-ag-ui-json-render-react'));
  for (const topic of [
    'streaming',
    'interrupts',
    'memory',
    'client-tools',
    'persistence',
    'durable-execution',
    'subgraphs',
    'time-travel',
    'deployment-runtime',
    'decisions',
  ]) {
    const selected = selectCockpitCaps(
      caps,
      new Set([`cockpit-langgraph-${topic}-python`]),
      { fullFleet: false }
    );
    assert.equal(selected.length, 2);
    assert.ok(
      selected.every(
        (cap) => cap.python === `cockpit/langgraph/${topic}/python`
      )
    );
    assert.ok(
      selected.some((cap) => cap.angular === `cockpit-langgraph-${topic}-react`)
    );
  }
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

test('native chat generative UI has an exact isolated key and route', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  assert.deepEqual(reactCockpitConfiguration('chat-generative-ui'), {
    topic: 'generative-ui',
    library: 'chat',
    adapter: 'langgraph',
    appPath: 'cockpit/chat/generative-ui/react',
    base: '/chat/generative-ui/react/',
    port: 4627,
    project: 'cockpit-chat-generative-ui-react',
    backend: {
      kind: 'aimock-langgraph', python: 'cockpit/chat/generative-ui/python',
      fixtures: 'cockpit/chat/generative-ui/angular/e2e/fixtures', langgraphPort: 5627,
    },
  });
  for (const key of [
    'generative-ui',
    'ag-ui-generative-ui',
    'chat-generative-ui/../timeline',
  ])
    assert.throws(() => reactCockpitConfiguration(key));
  assert.equal(reactCockpitConfiguration('ag-ui-json-render').port, 4612);
  assert.equal(reactCockpitConfiguration('chat-timeline').port, 4626);
});

 test('Skills backend changes select exactly both canonical frontends', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-deep-agents-skills-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-deep-agents-skills-angular', 'cockpit-deep-agents-skills-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/deep-agents/skills/python'));
 });

test('AG-UI Client Tools selects the two native frontends and one canonical backend', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const selected = selectCockpitCaps(deriveCockpitCaps(root), new Set(['cockpit-ag-ui-client-tools-python']), { fullFleet: false });
  assert.deepEqual(selected.map(cap => cap.angular).sort(), ['cockpit-ag-ui-client-tools-angular', 'cockpit-ag-ui-client-tools-react']);
  assert.ok(selected.every(cap => cap.python === 'cockpit/ag-ui/client-tools/python'));
  const frontends = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', 'const module = await import("./libs/cockpit-registry/src/lib/capability-registry.ts"); console.log(JSON.stringify((module.default ?? module).getCockpitFrontends()));'], { cwd: root, encoding: 'utf8', env: { ...process.env, TSX_TSCONFIG_PATH: 'tsconfig.base.json' } }));
  assert.deepEqual(frontends.map(frontend => frontend.project).sort(), deriveCockpitCaps(root).map(cap => cap.angular).sort());
  assert.deepEqual(frontends.filter(cap => cap.frontend === 'react').map(cap => cap.project).sort(), deriveCockpitCaps(root).filter(cap => cap.angular.endsWith('-react')).map(cap => cap.angular).sort());
  assert.equal(frontends.filter(cap => cap.frontend === 'angular').length, 43);
  assert.equal(frontends.find(cap => cap.project === 'cockpit-ag-ui-client-tools-react')?.runtimePath, 'ag-ui/client-tools/react');
});
test('aimock-backed React e2e setups match their closed configuration backends', async () => {
  const { reactCockpitConfiguration } = await import('./react-cockpit/configuration.mjs');
  const { readdirSync, readFileSync, existsSync } = await import('node:fs');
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
