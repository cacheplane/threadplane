import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import {
  getFrontendCapabilityDescriptor,
  capabilityModules,
} from './content-descriptors';
import { capabilities, getCockpitFrontends } from './capability-registry';
import type { CockpitManifestIdentity } from './manifest.types';

const streaming: CockpitManifestIdentity = {
  product: 'langgraph',
  section: 'core-capabilities',
  topic: 'streaming',
  page: 'overview',
  language: 'python',
};
it('registers native AG-UI A2UI React with resolvable authored assets and Angular default', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'ag-ui-a2ui-python');
  if (!canonical) throw Error('Missing canonical AG-UI A2UI');
  const identity = canonical.manifestIdentity as CockpitManifestIdentity;
  const react = getFrontendCapabilityDescriptor(identity, 'react');
  expect(react).toMatchObject({ id: 'ag-ui-a2ui-python-react', frontend: 'react', runtimeAdapter: 'ag-ui', runtimeUrl: 'ag-ui/a2ui/react', devPort: 4647, docsPath: canonical.docsPath.replace('/angular/', '/react/'), backendAssetPaths: canonical.backendAssetPaths, promptAssetPaths: canonical.promptAssetPaths, manifestIdentity: canonical.manifestIdentity });
  expect(getFrontendCapabilityDescriptor(identity, 'angular')).toBe(canonical);
  expect(react?.codeAssetPaths).toEqual([
    ...['app.tsx', 'application.ts', 'connection.ts', 'terminal.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/ag-ui/a2ui/react/src/${file}`),
    ...['index.ts', 'data.ts', 'protocol.ts', 'form.ts', 'actions.ts', 'views.tsx', 'surface.ts'].map(file => `libs/cockpit-a2ui-react/src/${file}`),
  ]);
  for (const asset of react?.codeAssetPaths ?? []) expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(true);
  const frontends = getCockpitFrontends();
  expect(frontends).toHaveLength(86);
  expect(frontends.filter(entry => entry.frontend === 'react')).toHaveLength(43);
  expect(frontends.filter(entry => entry.frontend === 'angular')).toHaveLength(43);
  expect(frontends.filter(entry => entry.port === 4647)).toHaveLength(1);
});
it('resolves native A2UI sources with the canonical backend, prompt and documentation identity', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'chat-a2ui-python');
  if (!canonical) throw Error('Missing canonical Chat A2UI');
  const identity = canonical.manifestIdentity as CockpitManifestIdentity;
  const react = getFrontendCapabilityDescriptor(identity, 'react');
  expect(react).toMatchObject({ id: 'chat-a2ui-python-react', frontend: 'react', runtimeAdapter: 'langgraph', runtimeUrl: 'chat/a2ui/react', devPort: 4646, docsPath: canonical.docsPath.replace('/angular/', '/react/'), backendAssetPaths: canonical.backendAssetPaths, promptAssetPaths: canonical.promptAssetPaths, manifestIdentity: canonical.manifestIdentity });
  expect(react?.codeAssetPaths).toEqual([...['app.tsx', 'application.ts', 'connection.ts', 'terminal.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/a2ui/react/src/${file}`), ...['index.ts', 'data.ts', 'protocol.ts', 'form.ts', 'actions.ts', 'views.tsx', 'surface.ts'].map(file => `libs/cockpit-a2ui-react/src/${file}`)]);
  for (const asset of react?.codeAssetPaths ?? []) expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(true);
  expect(getFrontendCapabilityDescriptor(identity, 'angular')).toBe(canonical);
  const frontends = getCockpitFrontends();
  expect(frontends.filter(entry => entry.frontend === 'react')).toHaveLength(43);
  expect(frontends.filter(entry => entry.frontend === 'angular')).toHaveLength(43);
  expect(frontends).toHaveLength(86);
  expect(frontends.find(entry => entry.project === 'cockpit-chat-a2ui-react')).toMatchObject({ port: 4646, runtimePath: 'chat/a2ui/react' });
});
it('resolves native Chat Debug while preserving the canonical Angular frontend', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'chat-debug-python');
  if (!canonical) throw Error('Missing canonical Chat Debug');
  const identity = canonical.manifestIdentity as CockpitManifestIdentity;
  const react = getFrontendCapabilityDescriptor(identity, 'react');
  expect(react).toMatchObject({ id: 'chat-debug-python-react', frontend: 'react', runtimeAdapter: 'langgraph', runtimeUrl: 'chat/debug/react', devPort: 4645, docsPath: '/docs/react/chat/components/chat-debug', backendAssetPaths: canonical.backendAssetPaths, promptAssetPaths: canonical.promptAssetPaths });
  expect(getFrontendCapabilityDescriptor(identity, 'angular')).toBe(canonical);
  expect(canonical).toMatchObject({ runtimeUrl: 'chat/debug', devPort: 4509 });
  expect(getCockpitFrontends().filter(entry => entry.project === 'cockpit-chat-debug-react')).toHaveLength(1);
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-chat-debug-react')).toMatchObject({ port: 4645, runtimePath: 'chat/debug/react' });
});
it('resolves one native Chat Theming frontend with canonical sources and Angular default', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'chat-theming-python');
  if (!canonical) throw Error('Missing canonical Chat Theming');
  const react = getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'react');
  expect(react).toMatchObject({ id: 'chat-theming-python-react', frontend: 'react', runtimeAdapter: 'langgraph', runtimeUrl: 'chat/theming/react', devPort: 4644, docsPath: '/docs/react/chat/guides/theming', backendAssetPaths: canonical.backendAssetPaths, promptAssetPaths: canonical.promptAssetPaths });
  const frontend = getCockpitFrontends().filter(entry => entry.project === 'cockpit-chat-theming-react');
  expect(frontend).toHaveLength(1);
  expect(frontend[0]).toMatchObject({ port: 4644, runtimePath: 'chat/theming/react' });
  expect(react?.codeAssetPaths).toEqual([...['app.tsx', 'application.ts', 'connection.ts', 'themes.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/chat/theming/react/src/${file}`), 'cockpit/chat/theming/react/project.json']);
  for (const asset of [...(react?.codeAssetPaths ?? []), ...(react?.backendAssetPaths ?? []), ...(react?.promptAssetPaths ?? [])]) expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(true);
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'angular')).toBe(canonical);
});
it('selects the Subagents React frontend without changing the Angular or Python deployment', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'deep-agents-subagents-python');
  if (!canonical) throw new Error('Missing canonical Subagents');
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-deep-agents-subagents-react')).toMatchObject({port: 4630, runtimePath: 'deep-agents/subagents/react'});
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-deep-agents-subagents-angular')).toMatchObject({port: 4312});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'react')).toMatchObject({runtimeUrl: 'deep-agents/subagents/react', devPort: 4630});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'angular')).toBe(canonical);
});
it('selects the Filesystem React frontend without changing the Angular or Python deployment', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'deep-agents-filesystem-python');
  if (!canonical) throw new Error('Missing canonical Filesystem');
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-deep-agents-filesystem-react')).toMatchObject({port: 4629, runtimePath: 'deep-agents/filesystem/react'});
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-deep-agents-filesystem-angular')).toMatchObject({port: 4311});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'react')).toMatchObject({runtimeUrl: 'deep-agents/filesystem/react', devPort: 4629});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'angular')).toBe(canonical);
});
it('resolves native Chat Generative UI with its canonical docs and existing backend', () => {
  const canonical=capabilityModules.find(entry=>entry.id==='chat-generative-ui-python');
  if(!canonical) throw Error('Missing canonical Chat Generative UI');
  const react=getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'react');
  expect(react).toMatchObject({id:'chat-generative-ui-python-react',frontend:'react',runtimeAdapter:'langgraph',runtimeUrl:'chat/generative-ui/react',devPort:4627,docsPath:'/docs/react/chat/guides/generative-ui',backendAssetPaths:canonical.backendAssetPaths,promptAssetPaths:canonical.promptAssetPaths});
  expect(canonical.backendAssetPaths).toEqual(['graph.py', 'dashboard_tools.py', 'operations.py', 'dashboard_contract.py'].map(file => `cockpit/chat/generative-ui/python/src/${file}`));
  for (const asset of canonical.backendAssetPaths) expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(true);
  expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','connection.ts','dashboard-views.tsx','dashboard-data.ts','dashboard-spec.ts','tool-evidence.ts','observation.ts','terminal.ts','main.tsx','styles.css'].map(file=>`cockpit/chat/generative-ui/react/src/${file}`));
  for(const asset of react?.codeAssetPaths ?? [])expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  expect(getCockpitFrontends().find(entry=>entry.project==='cockpit-chat-generative-ui-react')).toMatchObject({port:4627,runtimePath:'chat/generative-ui/react'});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'angular')).toBe(canonical);
});
it('resolves native Chat Timeline with its canonical docs and existing backend', () => {
  const canonical=capabilityModules.find(entry=>entry.id==='chat-timeline-python');
  if(!canonical) throw Error('Missing canonical Chat Timeline');
  const react=getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'react');
  expect(react).toMatchObject({id:'chat-timeline-python-react',frontend:'react',runtimeAdapter:'langgraph',runtimeUrl:'chat/timeline/react',devPort:4626,docsPath:'/docs/react/chat/components/chat-trace',backendAssetPaths:canonical.backendAssetPaths,promptAssetPaths:canonical.promptAssetPaths});
  expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','checkpoints.ts','preview.ts','authority.ts','connection.ts','main.tsx','styles.css'].map(file=>`cockpit/chat/timeline/react/src/${file}`));
  for(const asset of react?.codeAssetPaths ?? [])expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  expect(getCockpitFrontends().find(entry=>entry.project==='cockpit-chat-timeline-react')).toMatchObject({port:4626,runtimePath:'chat/timeline/react'});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'angular')).toBe(canonical);
});
it('resolves native Chat Threads with its canonical docs and existing backend', () => {
  const canonical=capabilityModules.find(entry=>entry.id==='chat-threads-python');
  if(!canonical) throw Error('Missing canonical Chat Threads');
  const react=getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'react');
  expect(react).toMatchObject({id:'chat-threads-python-react',frontend:'react',runtimeAdapter:'langgraph',runtimeUrl:'chat/threads/react',devPort:4625,docsPath:'/docs/react/chat/guides/thread-routing',backendAssetPaths:canonical.backendAssetPaths,promptAssetPaths:canonical.promptAssetPaths});
  expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','authority.ts','records.ts','connection.ts','main.tsx','styles.css'].map(file=>`cockpit/chat/threads/react/src/${file}`));
  for(const asset of react?.codeAssetPaths ?? [])expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  expect(getCockpitFrontends().find(entry=>entry.project==='cockpit-chat-threads-react')).toMatchObject({port:4625,runtimePath:'chat/threads/react'});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'angular')).toBe(canonical);
});
it('resolves native Chat Subagents with its canonical docs and existing backend', () => {
  const canonical=capabilityModules.find(entry=>entry.id==='chat-subagents-python');
  if(!canonical) throw Error('Missing canonical Chat Subagents');
  const react=getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'react');
  expect(react).toMatchObject({id:'chat-subagents-python-react',frontend:'react',runtimeAdapter:'langgraph',runtimeUrl:'chat/subagents/react',devPort:4624,docsPath:'/docs/react/chat/components/chat-subagent-card',backendAssetPaths:canonical.backendAssetPaths,promptAssetPaths:canonical.promptAssetPaths});
  expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','authority.ts','projection.ts','children.ts','connection.ts','main.tsx','styles.css'].map(file=>`cockpit/chat/subagents/react/src/${file}`));
  for(const asset of react?.codeAssetPaths ?? [])expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  expect(getCockpitFrontends().find(entry=>entry.project==='cockpit-chat-subagents-react')).toMatchObject({port:4624,runtimePath:'chat/subagents/react'});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'angular')).toBe(canonical);
});
it('resolves native Chat Tool Calls with its canonical docs and existing backend', () => {
  const canonical=capabilityModules.find(entry=>entry.id==='chat-tool-calls-python');
  if(!canonical) throw Error('Missing canonical Chat Tool Calls');
  const react=getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'react');
  expect(react).toMatchObject({id:'chat-tool-calls-python-react',frontend:'react',runtimeAdapter:'langgraph',runtimeUrl:'chat/tool-calls/react',devPort:4623,docsPath:'/docs/react/chat/components/chat-tool-calls',backendAssetPaths:canonical.backendAssetPaths,promptAssetPaths:canonical.promptAssetPaths});
  expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','authority.ts','projection.ts','connection.ts','main.tsx','styles.css'].map(file=>`cockpit/chat/tool-calls/react/src/${file}`));
  for(const asset of react?.codeAssetPaths ?? [])expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  expect(getCockpitFrontends().find(entry=>entry.project==='cockpit-chat-tool-calls-react')).toMatchObject({port:4623,runtimePath:'chat/tool-calls/react'});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'angular')).toBe(canonical);
});
it('resolves native Chat Interrupts with its canonical docs and existing backend', () => {
  const canonical=capabilityModules.find(entry=>entry.id==='chat-interrupts-python');
  if(!canonical) throw Error('Missing canonical Chat Interrupts');
  const react=getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'react');
  expect(react).toMatchObject({id:'chat-interrupts-python-react',frontend:'react',runtimeAdapter:'langgraph',runtimeUrl:'chat/interrupts/react',devPort:4622,docsPath:'/docs/react/chat/components/chat-interrupt-panel',backendAssetPaths:canonical.backendAssetPaths,promptAssetPaths:canonical.promptAssetPaths});
  expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','authority.ts','connection.ts','main.tsx','styles.css'].map(file=>`cockpit/chat/interrupts/react/src/${file}`));
  for(const asset of react?.codeAssetPaths ?? [])expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  expect(getCockpitFrontends().find(entry=>entry.project==='cockpit-chat-interrupts-react')).toMatchObject({port:4622,runtimePath:'chat/interrupts/react'});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'angular')).toBe(canonical);
});
it('resolves native Chat Input with its canonical docs and existing backend', () => {
  const canonical=capabilityModules.find(entry=>entry.id==='chat-input-python');
  if(!canonical) throw Error('Missing canonical Chat Input');
  const react=getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'react');
  expect(react).toMatchObject({id:'chat-input-python-react',frontend:'react',runtimeAdapter:'langgraph',runtimeUrl:'chat/input/react',devPort:4621,docsPath:'/docs/react/chat/components/chat-input',backendAssetPaths:canonical.backendAssetPaths,promptAssetPaths:canonical.promptAssetPaths});
  expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','connection.ts','main.tsx','styles.css'].map(file=>`cockpit/chat/input/react/src/${file}`));
  for(const asset of react?.codeAssetPaths ?? [])expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  expect(getCockpitFrontends().find(entry=>entry.project==='cockpit-chat-input-react')).toMatchObject({port:4621,runtimePath:'chat/input/react'});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'angular')).toBe(canonical);
});
it('resolves native Chat Messages with its canonical docs and existing backend', () => {
  const canonical=capabilityModules.find(entry=>entry.id==='chat-messages-python');
  if(!canonical) throw Error('Missing canonical Chat Messages');
  const react=getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'react');
  expect(react).toMatchObject({id:'chat-messages-python-react',frontend:'react',runtimeAdapter:'langgraph',runtimeUrl:'chat/messages/react',devPort:4620,docsPath:'/docs/react/chat/concepts/message-model',backendAssetPaths:canonical.backendAssetPaths,promptAssetPaths:canonical.promptAssetPaths});
  expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','connection.ts','main.tsx','styles.css'].map(file=>`cockpit/chat/messages/react/src/${file}`));
  for(const asset of react?.codeAssetPaths ?? [])expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  expect(getCockpitFrontends().find(entry=>entry.project==='cockpit-chat-messages-react')).toMatchObject({port:4620,runtimePath:'chat/messages/react'});
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity,'angular')).toBe(canonical);
});

it('resolves native Computed Functions with exact pure-function sources and no backend assets', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'render-computed-functions-python');
  if (!canonical) throw Error('Missing canonical Computed Functions');
  const react = getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'react');
  expect(react).toMatchObject({ runtimeAdapter: 'none', frontend: 'react', runtimeUrl: 'render/computed-functions/react', devPort: 4619, docsPath: '/docs/react/render/guides/computed-functions', promptAssetPaths: [], backendAssetPaths: [] });
  expect(react?.codeAssetPaths).toEqual(['app.tsx','functions.ts','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/computed-functions/react/src/${file}`));
  for (const asset of react?.codeAssetPaths ?? []) expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(true);
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-render-computed-functions-react')).toMatchObject({ port: 4619, runtimePath: 'render/computed-functions/react' });
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'angular')).toBe(canonical);
});

it('resolves local React Element Rendering on its canonical API page without Python assets', () => {
  const canonical = capabilityModules.find(
    (entry) => entry.id === 'render-element-rendering-python'
  );
  if (!canonical) throw Error('Missing canonical Element Rendering');
  const react = getFrontendCapabilityDescriptor(
    canonical.manifestIdentity as CockpitManifestIdentity,
    'react'
  );
  expect(react).toMatchObject({
    docsPath: '/docs/react/render/guides/element-rendering',
    runtimeAdapter: 'none',
    frontend: 'react',
    runtimeUrl: 'render/element-rendering/react',
    devPort: 4618,
    promptAssetPaths: [],
    backendAssetPaths: [],
  });
  expect(react?.codeAssetPaths).toEqual(
    [
      'app.tsx',
      'playback.ts',
      'projection.ts',
      'specs.ts',
      'views.tsx',
      'main.tsx',
      'styles.css',
    ].map((file) => `cockpit/render/element-rendering/react/src/${file}`)
  );
  expect(
    getCockpitFrontends().find(
      (entry) => entry.project === 'cockpit-render-element-rendering-react'
    )
  ).toMatchObject({
    port: 4618,
    runtimePath: 'render/element-rendering/react',
  });
  expect(
    getFrontendCapabilityDescriptor(
      canonical.manifestIdentity as CockpitManifestIdentity,
      'angular'
    )
  ).toBe(canonical);
});

it('resolves local React Component Registry with host state sources and no Python assets', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'render-registry-python');
  if (!canonical) throw Error('Missing canonical Component Registry');
  const react = getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'react');
  expect(react).toMatchObject({ runtimeAdapter: 'none', frontend: 'react', runtimeUrl: 'render/registry/react', devPort: 4617, promptAssetPaths: [], backendAssetPaths: [] });
  expect(react?.codeAssetPaths).toEqual(['app.tsx','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/registry/react/src/${file}`));
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-render-registry-react')).toMatchObject({ port: 4617, runtimePath: 'render/registry/react' });
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'angular')).toBe(canonical);
});

it('resolves local React Repeat Loops with host state sources and no Python assets', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'render-repeat-loops-python');
  if (!canonical) throw Error('Missing canonical Repeat Loops');
  const react = getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'react');
  expect(react).toMatchObject({ runtimeAdapter: 'none', frontend: 'react', runtimeUrl: 'render/repeat-loops/react', devPort: 4616, promptAssetPaths: [], backendAssetPaths: [] });
  expect(react?.codeAssetPaths).toEqual(['app.tsx','items.ts','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/repeat-loops/react/src/${file}`));
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-render-repeat-loops-react')).toMatchObject({ port: 4616, runtimePath: 'render/repeat-loops/react' });
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'angular')).toBe(canonical);
});

it('resolves local React State Management with host state sources and no Python assets', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'render-state-management-python');
  if (!canonical) throw Error('Missing canonical State Management');
  const react = getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'react');
  expect(react).toMatchObject({ runtimeAdapter: 'none', frontend: 'react', runtimeUrl: 'render/state-management/react', devPort: 4615, promptAssetPaths: [], backendAssetPaths: [] });
  expect(react?.codeAssetPaths).toEqual(['app.tsx','state.ts','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/state-management/react/src/${file}`));
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-render-state-management-react')).toMatchObject({ port: 4615, runtimePath: 'render/state-management/react' });
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'angular')).toBe(canonical);
});

it('resolves local React Render Spec without inheriting Python or runtime assets', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'render-spec-rendering-python');
  if (!canonical) throw Error('Missing canonical Render Spec');
  const react = getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'react');
  expect(react).toMatchObject({ runtimeAdapter: 'none', frontend: 'react', runtimeUrl: 'render/spec-rendering/react', devPort: 4614, promptAssetPaths: [], backendAssetPaths: [] });
  expect(react?.codeAssetPaths).toEqual(['app.tsx','playback.ts','projection.ts','specs.ts','views.tsx','main.tsx','styles.css'].map(file => `cockpit/render/spec-rendering/react/src/${file}`));
  expect(getCockpitFrontends().find(entry => entry.project === 'cockpit-render-spec-rendering-react')).toMatchObject({ port: 4614, runtimePath: 'render/spec-rendering/react' });
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'angular')).toBe(canonical);
});

describe('registered React public previews', () => {
  it('resolves native trip specialists on the canonical subagents guide with an unchanged Angular default', () => {
    const identity = {
      ...streaming,
      product: 'ag-ui' as const,
      topic: 'subagents',
    };
    const react = getFrontendCapabilityDescriptor(identity, 'react');
    expect(react?.docsPath).toBe('/docs/react/ag-ui/guides/subagents');
    expect(react?.runtimeAdapter).toBe('ag-ui');
    expect(react?.runtimeUrl).toBe('ag-ui/subagents/react');
    expect(react?.devPort).toBe(4613);
    expect(react?.codeAssetPaths).toEqual(
      [
        'app.tsx',
        'application.ts',
        'children.ts',
        'policy.ts',
        'connection.ts',
        'main.tsx',
      ].map((file) => `cockpit/ag-ui/subagents/react/src/${file}`)
    );
    expect(react?.backendAssetPaths).toEqual(
      [
        'graph.py',
        'server.py',
        'streaming/subagent_emitting_agent.py',
        'streaming/subagent_stream_handler.py',
      ].map((file) => `cockpit/ag-ui/subagents/python/src/${file}`)
    );
    expect(
      getFrontendCapabilityDescriptor(identity, 'angular')?.runtimeUrl
    ).toBe('ag-ui/subagents');
    expect(
      getFrontendCapabilityDescriptor(
        { ...identity, topic: 'testing' },
        'react'
      )
    ).toBeUndefined();
    for (const asset of [
      ...(react?.codeAssetPaths ?? []),
      ...(react?.backendAssetPaths ?? []),
    ])
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(
        true
      );
  });
  it('resolves native JSON Render with the authored dashboard catalog and unchanged Angular default', () => {
    const identity={...streaming,product:'ag-ui' as const,topic:'json-render'};
    const react=getFrontendCapabilityDescriptor(identity,'react');
    expect(react?.docsPath).toBe('/docs/react/ag-ui/guides/json-render');
    expect(react?.runtimeAdapter).toBe('ag-ui');
    expect(react?.runtimeUrl).toBe('ag-ui/json-render/react');
    expect(react?.devPort).toBe(4612);
    expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','dashboard-policy.ts','dashboard-data.ts','dashboard-spec.ts','dashboard-views.tsx','connection.ts','main.tsx'].map(file=>`cockpit/ag-ui/json-render/react/src/${file}`));
    expect(react?.backendAssetPaths).toEqual(['graph.py','dashboard_tools.py','server.py'].map(file=>`cockpit/ag-ui/json-render/python/src/${file}`));
    expect(getFrontendCapabilityDescriptor(identity,'angular')?.runtimeUrl).toBe('ag-ui/json-render');
    expect(getFrontendCapabilityDescriptor({...identity,topic:'testing'},'react')).toBeUndefined();
    expect(getCockpitFrontends().filter(frontend=>frontend.frontend==='react')).toHaveLength(capabilities.filter(capability => capability.react).length);
    expect(getCockpitFrontends()).toHaveLength(capabilities.length + capabilities.filter(capability => capability.react).length);
    for(const asset of [...(react?.codeAssetPaths??[]),...(react?.backendAssetPaths??[])])expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  });
  it('resolves AG-UI Tool Views with authored weather policy and unchanged server-tool endpoint', () => {
    const identity = { ...streaming, product: 'ag-ui' as const, topic: 'tool-views' };
    const react = getFrontendCapabilityDescriptor(identity, 'react');
    expect(react?.docsPath).toBe('/docs/react/ag-ui/guides/tool-views');
    expect(react?.runtimeAdapter).toBe('ag-ui');
    expect(react?.runtimeUrl).toBe('ag-ui/tool-views/react');
    expect(react?.devPort).toBe(4611);
    expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','tool-view-policy.ts','weather-card.tsx','connection.ts','main.tsx'].map(file => `cockpit/ag-ui/tool-views/react/src/${file}`));
    expect(react?.backendAssetPaths).toEqual(['graph.py','server.py'].map(file => `cockpit/ag-ui/tool-views/python/src/${file}`));
    expect(getFrontendCapabilityDescriptor(identity,'angular')?.runtimeUrl).toBe('ag-ui/tool-views');
    expect(getFrontendCapabilityDescriptor({...identity,topic:'testing'},'react')).toBeUndefined();
    for (const asset of [...(react?.codeAssetPaths ?? []),...(react?.backendAssetPaths ?? [])])
      expect(existsSync(new URL('../../../../'+asset,import.meta.url))).toBe(true);
  });
  it('resolves native AG-UI Interrupts on its canonical guide with exact React and native backend sources', () => {
    const identity = { ...streaming, product: 'ag-ui' as const, topic: 'interrupts' };
    const react = getFrontendCapabilityDescriptor(identity, 'react');
    expect(react?.docsPath).toBe('/docs/react/ag-ui/guides/interrupts');
    expect(react?.runtimeAdapter).toBe('ag-ui');
    expect(react?.runtimeUrl).toBe('ag-ui/interrupts/react');
    expect(react?.devPort).toBe(4610);
    expect(react?.codeAssetPaths).toEqual(['app.tsx', 'application.ts', 'approval-policy.ts', 'connection.ts', 'main.tsx'].map(file => `cockpit/ag-ui/interrupts/react/src/${file}`));
    expect(react?.backendAssetPaths).toEqual(['graph.py', 'native_agent.py', 'server.py'].map(file => `cockpit/ag-ui/interrupts/python/src/${file}`));
    expect(getFrontendCapabilityDescriptor(identity, 'angular')?.runtimeUrl).toBe('ag-ui/interrupts');
    expect(getFrontendCapabilityDescriptor({ ...identity, product: 'langgraph' }, 'react')?.runtimeUrl).toBe('langgraph/interrupts/react');
    const frontends = getCockpitFrontends();
    expect(frontends.filter(frontend => frontend.frontend === 'react')).toHaveLength(capabilities.filter(capability => capability.react).length);
    expect(frontends).toHaveLength(capabilities.length + capabilities.filter(capability => capability.react).length);
    expect(new Set(frontends.map(frontend => frontend.project)).size).toBe(frontends.length);
    for (const asset of [...(react?.codeAssetPaths ?? []), ...(react?.backendAssetPaths ?? [])])
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(true);
  });
  it('resolves AG-UI Streaming on its existing Event Mapping reference without borrowing LangGraph', () => {
    const identity = { ...streaming, product: 'ag-ui' as const };
    const react = getFrontendCapabilityDescriptor(identity, 'react');
    expect(react?.docsPath).toBe('/docs/react/ag-ui/reference/event-mapping');
    expect(react?.runtimeAdapter).toBe('ag-ui');
    expect(react?.runtimeUrl).toBe('ag-ui/streaming/react');
    expect(react?.devPort).toBe(4609);
    expect(react?.codeAssetPaths).toEqual(['app.tsx','application.ts','canonical-transcript.ts','connection.ts','main.tsx'].map(file=>`cockpit/ag-ui/streaming/react/src/${file}`));
    expect(react?.backendAssetPaths).toContain('cockpit/ag-ui/streaming/python/src/server.py');
    expect(getFrontendCapabilityDescriptor(identity,'angular')?.runtimeUrl).toBe('ag-ui/streaming');
    expect(getFrontendCapabilityDescriptor(streaming,'react')?.runtimeUrl).toBe('langgraph/streaming/react');
    expect(getCockpitFrontends().filter(x=>x.frontend==='react')).toHaveLength(capabilities.filter(capability => capability.react).length);
    expect(getCockpitFrontends()).toHaveLength(capabilities.length + capabilities.filter(capability => capability.react).length);
  });
  it('maps the canonical Deployment guide to the exact Deployment Runtime React sources', () => {
    const identity = { ...streaming, topic: 'deployment-runtime' };
    const react = getFrontendCapabilityDescriptor(identity, 'react');
    expect(react?.docsPath).toBe('/docs/react/langgraph/guides/deployment');
    expect(react?.runtimeUrl).toBe('langgraph/deployment-runtime/react');
    expect(react?.devPort).toBe(4608);
    expect(react?.codeAssetPaths).toEqual(
      [
        'app.tsx',
        'application.ts',
        'canonical-history.ts',
        'connection.ts',
        'main.tsx',
      ].map((file) => `cockpit/langgraph/deployment-runtime/react/src/${file}`)
    );
    expect(react?.backendAssetPaths).toContain(
      'cockpit/langgraph/deployment-runtime/python/src/graph.py'
    );
    expect(
      react?.codeAssetPaths.some((path) => path.includes('/angular/'))
    ).toBe(false);
    expect(
      getFrontendCapabilityDescriptor(identity, 'angular')?.runtimeUrl
    ).toBe('langgraph/deployment-runtime');
    expect(
      getCockpitFrontends().filter((frontend) => frontend.frontend === 'react')
    ).toHaveLength(capabilities.filter(capability => capability.react).length);
    expect(getCockpitFrontends()).toHaveLength(capabilities.length + capabilities.filter(capability => capability.react).length);
  });
  it('resolves Time Travel with exact owner, checkpoint eligibility and canonical identity sources', () => {
    const identity = { ...streaming, topic: 'time-travel' };
    const react = getFrontendCapabilityDescriptor(identity, 'react');
    expect(react?.docsPath).toBe('/docs/react/langgraph/guides/time-travel');
    expect(react?.runtimeUrl).toBe('langgraph/time-travel/react');
    expect(react?.codeAssetPaths).toEqual(
      expect.arrayContaining([
        'cockpit/langgraph/time-travel/react/src/app.tsx',
        'cockpit/langgraph/time-travel/react/src/application.ts',
        'cockpit/langgraph/time-travel/react/src/checkpoint-history.ts',
        'cockpit/langgraph/time-travel/react/src/canonical-history.ts',
        'cockpit/langgraph/time-travel/react/src/connection.ts',
      ])
    );
    expect(react?.backendAssetPaths).toContain(
      'cockpit/langgraph/time-travel/python/src/graph.py'
    );
    expect(
      react?.codeAssetPaths.some((path) => path.includes('/angular/'))
    ).toBe(false);
    expect(
      getFrontendCapabilityDescriptor(identity, 'angular')?.runtimeUrl
    ).toBe('langgraph/time-travel');
  });

  it('resolves subgraphs with the parent owner and actual child graph sources', () => {
    const identity = { ...streaming, topic: 'subgraphs' };
    const react = getFrontendCapabilityDescriptor(identity, 'react');
    expect(react?.docsPath).toBe('/docs/react/langgraph/guides/subgraphs');
    expect(react?.runtimeUrl).toBe('langgraph/subgraphs/react');
    expect(react?.devPort).toBe(4606);
    expect(react?.codeAssetPaths).toEqual(
      ['app.tsx', 'application.ts', 'connection.ts', 'main.tsx'].map(
        (file) => `cockpit/langgraph/subgraphs/react/src/${file}`
      )
    );
    expect(react?.backendAssetPaths).toEqual([
      'cockpit/langgraph/subgraphs/python/src/graph.py',
      'cockpit/langgraph/subgraphs/python/src/delegation.py',
    ]);
    expect(react?.promptAssetPaths).toEqual([
      'cockpit/langgraph/subgraphs/python/prompts/subgraphs.md',
    ]);
    for (const asset of [
      ...(react?.codeAssetPaths ?? []),
      ...(react?.backendAssetPaths ?? []),
      ...(react?.promptAssetPaths ?? []),
    ])
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(
        true
      );
    expect(
      getFrontendCapabilityDescriptor(identity, 'angular')?.runtimeUrl
    ).toBe('langgraph/subgraphs');
  });
  it('resolves durable execution with explicit checkpoint and final-answer sources', () => {
    const react = getFrontendCapabilityDescriptor(
      { ...streaming, topic: 'durable-execution' },
      'react'
    );
    expect(react?.docsPath).toBe('/docs/react/langgraph/guides/durable-execution');
    expect(react?.runtimeUrl).toBe('langgraph/durable-execution/react');
    expect(react?.devPort).toBe(4605);
    expect(react?.codeAssetPaths).toEqual(
      ['app.tsx', 'application.ts', 'connection.ts', 'main.tsx'].map(
        (file) => `cockpit/langgraph/durable-execution/react/src/${file}`
      )
    );
    expect(react?.backendAssetPaths).toContain(
      'cockpit/langgraph/durable-execution/python/src/graph.py'
    );
    for (const asset of [
      ...(react?.codeAssetPaths ?? []),
      ...(react?.backendAssetPaths ?? []),
      ...(react?.promptAssetPaths ?? []),
    ])
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(
        true
      );
    expect(
      getFrontendCapabilityDescriptor(
        { ...streaming, topic: 'durable-execution' },
        'angular'
      )?.runtimeUrl
    ).toBe('langgraph/durable-execution');
  });
  it('resolves persistence with the page-local picker and shared checkpoint backend', () => {
    const react = getFrontendCapabilityDescriptor(
      { ...streaming, topic: 'persistence' },
      'react'
    );
    expect(react?.docsPath).toBe('/docs/react/langgraph/guides/persistence');
    expect(react?.runtimeUrl).toBe('langgraph/persistence/react');
    expect(react?.devPort).toBe(4604);
    expect(react?.codeAssetPaths).toEqual(
      ['app.tsx', 'application.ts', 'connection.ts', 'main.tsx'].map(
        (file) => `cockpit/langgraph/persistence/react/src/${file}`
      )
    );
    expect(react?.backendAssetPaths).toContain(
      'cockpit/langgraph/persistence/python/src/graph.py'
    );
    for (const asset of [
      ...(react?.codeAssetPaths ?? []),
      ...(react?.backendAssetPaths ?? []),
      ...(react?.promptAssetPaths ?? []),
    ])
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(
        true
      );
    expect(
      getFrontendCapabilityDescriptor(
        { ...streaming, topic: 'persistence' },
        'angular'
      )?.runtimeUrl
    ).toBe('langgraph/persistence');
  });
  it('resolves client tools from the canonical Chat guide with all authored source contracts', () => {
    const react = getFrontendCapabilityDescriptor(
      { ...streaming, topic: 'client-tools' },
      'react'
    );
    expect(react?.docsPath).toBe('/docs/react/chat/guides/client-tools');
    expect(react?.runtimeUrl).toBe('langgraph/client-tools/react');
    expect(react?.devPort).toBe(4603);
    expect(react?.codeAssetPaths).toEqual(
      [
        'app.tsx',
        'application.ts',
        'tools.ts',
        'booking.tsx',
        'connection.ts',
        'main.tsx',
      ].map((file) => `cockpit/langgraph/client-tools/react/src/${file}`)
    );
    expect(react?.backendAssetPaths).toContain(
      'cockpit/langgraph/client-tools/python/src/graph.py'
    );
    for (const asset of [
      ...(react?.codeAssetPaths ?? []),
      ...(react?.backendAssetPaths ?? []),
      ...(react?.promptAssetPaths ?? []),
    ])
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(
        true
      );
    expect(
      getFrontendCapabilityDescriptor(
        { ...streaming, topic: 'client-tools' },
        'angular'
      )?.runtimeUrl
    ).toBe('langgraph/client-tools');
  });
  it('resolves model decisions from the React concept page with all authored source contracts', () => {
    const react = getFrontendCapabilityDescriptor(
      { ...streaming, topic: 'decisions' },
      'react'
    );
    expect(react?.docsPath).toBe('/docs/react/langgraph/concepts/model-decisions');
    expect(react?.runtimeUrl).toBe('langgraph/decisions/react');
    expect(react?.devPort).toBe(4633);
    expect(react?.codeAssetPaths).toEqual(
      [
        'app.tsx',
        'application.ts',
        'tools.ts',
        'components.tsx',
        'offered.ts',
        'offered-panel.tsx',
        'connection.ts',
        'main.tsx',
      ].map((file) => `cockpit/langgraph/decisions/react/src/${file}`)
    );
    expect(react?.backendAssetPaths).toContain(
      'cockpit/langgraph/decisions/python/src/graph.py'
    );
    for (const asset of [
      ...(react?.codeAssetPaths ?? []),
      ...(react?.backendAssetPaths ?? []),
      ...(react?.promptAssetPaths ?? []),
    ])
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(
        true
      );
    expect(
      getFrontendCapabilityDescriptor(
        { ...streaming, topic: 'decisions' },
        'angular'
      )?.runtimeUrl
    ).toBe('langgraph/decisions');
  });
  it('resolves memory with literal React sources and the existing Python graph and prompt', () => {
    const react = getFrontendCapabilityDescriptor(
      { ...streaming, topic: 'memory' },
      'react'
    );
    expect(react?.runtimeUrl).toBe('langgraph/memory/react');
    expect(react?.devPort).toBe(4602);
    expect(react?.manifestIdentity).toEqual({ ...streaming, topic: 'memory' });
    expect(react?.codeAssetPaths).toEqual(
      ['app.tsx', 'application.ts', 'connection.ts', 'main.tsx'].map(
        (file) => `cockpit/langgraph/memory/react/src/${file}`
      )
    );
    expect(react?.backendAssetPaths).toEqual([
      'cockpit/langgraph/memory/python/src/graph.py',
    ]);
    expect(react?.promptAssetPaths).toEqual([
      'cockpit/langgraph/memory/python/prompts/memory.md',
    ]);
    for (const asset of [
      ...(react?.codeAssetPaths ?? []),
      ...(react?.backendAssetPaths ?? []),
      ...(react?.promptAssetPaths ?? []),
    ])
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(
        true
      );
    expect(
      getFrontendCapabilityDescriptor(
        { ...streaming, topic: 'memory' },
        'angular'
      )?.runtimeUrl
    ).toBe('langgraph/memory');
  });
  it('resolves the interrupts preview with its actual sources and shared Python backend', () => {
    const react = getFrontendCapabilityDescriptor(
      { ...streaming, topic: 'interrupts' },
      'react'
    );
    expect(react?.runtimeUrl).toBe('langgraph/interrupts/react');
    expect(react?.devPort).toBe(4601);
    expect(react?.manifestIdentity).toEqual({
      ...streaming,
      topic: 'interrupts',
    });
    expect(react?.codeAssetPaths).toEqual([
      'cockpit/langgraph/interrupts/react/src/app.tsx',
      'cockpit/langgraph/interrupts/react/src/application.ts',
      'cockpit/langgraph/interrupts/react/src/connection.ts',
      'cockpit/langgraph/interrupts/react/src/main.tsx',
    ]);
    expect(react?.backendAssetPaths).toContain(
      'cockpit/langgraph/interrupts/python/src/graph.py'
    );
    for (const asset of [
      ...(react?.codeAssetPaths ?? []),
      ...(react?.backendAssetPaths ?? []),
    ])
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(
        true
      );
    expect(
      react?.codeAssetPaths.some((path) => path.includes('/angular/'))
    ).toBe(false);
    expect(
      getFrontendCapabilityDescriptor(
        { ...streaming, topic: 'interrupts' },
        'angular'
      )?.runtimeUrl
    ).toBe('langgraph/interrupts');
  });
  it('resolves actual React source and runtime without changing the backend language', () => {
    const react = getFrontendCapabilityDescriptor(streaming, 'react');
    expect(react?.runtimeUrl).toBe('langgraph/streaming/react');
    expect(react?.devPort).toBe(4600);
    expect(react?.manifestIdentity.language).toBe('python');
    expect(react?.codeAssetPaths).toContain(
      'cockpit/langgraph/streaming/react/src/app.tsx'
    );
    for (const asset of [
      ...(react?.codeAssetPaths ?? []),
      ...(react?.backendAssetPaths ?? []),
    ]) {
      expect(existsSync(new URL('../../../../' + asset, import.meta.url))).toBe(
        true
      );
    }
    expect(
      react?.codeAssetPaths.some((path) => path.includes('/angular/'))
    ).toBe(false);
  });

  it('keeps legacy Angular descriptors and unsupported React topics honest', () => {
    expect(capabilityModules).toHaveLength(43);
    expect(
      getFrontendCapabilityDescriptor(streaming, 'angular')?.runtimeUrl
    ).toBe('langgraph/streaming');
    expect(
      getFrontendCapabilityDescriptor(
        { ...streaming, topic: 'testing' },
        'react'
      )
    ).toBeUndefined();
  });

  it('enumerates deployable frontend identities with distinct paths and projects', () => {
    const frontends = getCockpitFrontends();
    expect(frontends).toHaveLength(capabilities.length + capabilities.filter(capability => capability.react).length);
    expect(new Set(frontends.map((entry) => entry.runtimePath)).size).toBe(frontends.length);
    expect(new Set(frontends.map((entry) => entry.project)).size).toBe(frontends.length);
    expect(new Set(frontends.map((entry) => entry.port)).size).toBe(frontends.length);
    expect(new Set(frontends.map((entry) => entry.buildOutput)).size).toBe(frontends.length);
    expect(
      frontends.find(
        (entry) => entry.project === 'cockpit-langgraph-memory-react'
      )
    ).toMatchObject({
      frontend: 'react',
      port: 4602,
      runtimePath: 'langgraph/memory/react',
      buildOutput: 'dist/cockpit/langgraph/memory/react',
    });
    expect(
      frontends.find(
        (entry) => entry.project === 'cockpit-langgraph-interrupts-react'
      )
    ).toMatchObject({
      frontend: 'react',
      port: 4601,
      runtimePath: 'langgraph/interrupts/react',
      buildOutput: 'dist/cockpit/langgraph/interrupts/react',
    });
    expect(frontends.find((entry) => entry.frontend === 'react')).toMatchObject(
      {
        project: 'cockpit-langgraph-streaming-react',
        port: 4600,
        runtimePath: 'langgraph/streaming/react',
        buildOutput: 'dist/cockpit/langgraph/streaming/react',
      }
    );
  });
});

 it('resolves AG-UI Client Tools React from one native backend while retaining Angular default', () => {
  const canonical = capabilityModules.find(entry => entry.id === 'ag-ui-client-tools-python');
  if (!canonical) throw Error('Missing canonical AG-UI Client Tools');
  const react = getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'react');
  expect(react).toMatchObject({ id: 'ag-ui-client-tools-python-react', frontend: 'react', runtimeAdapter: 'ag-ui', runtimeUrl: 'ag-ui/client-tools/react', devPort: 4640, docsPath: '/docs/react/ag-ui/guides/client-tools', backendAssetPaths: canonical.backendAssetPaths, promptAssetPaths: canonical.promptAssetPaths });
  expect(react?.codeAssetPaths).toEqual([
    ...['app.tsx', 'tools.ts', 'booking.tsx', 'application.ts', 'projection.ts', 'weather-card.tsx', 'connection.ts', 'main.tsx', 'styles.css'].map(file => `cockpit/ag-ui/client-tools/react/src/${file}`),
    'cockpit/ag-ui/client-tools/react/project.json',
    'cockpit/ag-ui/client-tools/python/prompts/client-tools.md',
  ]);
  for (const asset of react?.codeAssetPaths ?? []) expect(existsSync(new URL('../../../../'+asset, import.meta.url))).toBe(true);
  expect(getFrontendCapabilityDescriptor(canonical.manifestIdentity as CockpitManifestIdentity, 'angular')).toBe(canonical);
  expect(getCockpitFrontends().filter(entry => entry.product === 'ag-ui' && entry.topic === 'client-tools')).toEqual([
    { frontend: 'angular', project: 'cockpit-ag-ui-client-tools-angular', port: 4325, product: 'ag-ui', topic: 'client-tools', runtimePath: 'ag-ui/client-tools', buildOutput: 'dist/cockpit/ag-ui/client-tools/angular' },
    { frontend: 'react', project: 'cockpit-ag-ui-client-tools-react', port: 4640, product: 'ag-ui', topic: 'client-tools', runtimePath: 'ag-ui/client-tools/react', buildOutput: 'dist/cockpit/ag-ui/client-tools/react' },
  ]);
});
