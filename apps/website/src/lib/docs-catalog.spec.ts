import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { capabilityModules, frontendCapabilityModules } from '@threadplane/cockpit-registry';
import entrypoints from '../../content/api/entrypoints.json';
import { findDocsPage, specialDocsPages } from './docs-config';
import {
  documentCatalog,
  getDocumentVariant,
  getFrameworkDocuments,
  getNarrativeDocuments,
  resolveNarrativeDocument,
} from './docs-catalog';

const contentRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../content/docs');

describe('explicit narrative document catalog', () => {
  it('routes every authored MDX file through the catalog or a special docs page', () => {
    const authored = fs.readdirSync(contentRoot, { recursive: true })
      .map(String)
      .filter(file => file.endsWith('.mdx'))
      .map(file => file.split(path.sep).join('/'))
      .sort();
    const routed = [
      ...getNarrativeDocuments().map(doc => doc.source),
      ...specialDocsPages.map(page => page.contentPath),
    ].sort();

    // The forward check below catches missing files; this inverse check also
    // catches articles left on disk after their navigation/route is removed.
    expect(authored).toEqual(routed);
  });

  it('keeps logical identities and canonical variant destinations unique', () => {
    const angularOnly = documentCatalog.filter(({variants}) => variants.angular && !variants.react);
    expect(angularOnly.map(doc => doc.id).sort()).toEqual([
      'chat/components/chat-activity-template',
      'chat/components/chat-interrupt-template',
      'chat/components/chat-run-activity-template',
      'chat/components/chat-tool-call-card',
      'chat/components/chat-tool-call-template',
      'langgraph/concepts/angular-signals',
    ]);
    for (const id of ['langgraph/concepts/react-hooks', 'chat/guides/render-props', 'chat/guides/client-boundaries']) {
      expect(getDocumentVariant(id,'react')?.href).toBe('/docs/react/' + id);
      expect(getDocumentVariant(id,'angular')).toBeUndefined();
    }
    expect(new Set(documentCatalog.map(doc => doc.id)).size).toBe(documentCatalog.length);
    const variants = getNarrativeDocuments();
    expect(variants.filter(doc => doc.scope === 'react')).toHaveLength(121);
    expect(getDocumentVariant('runtimes/aws-strands/agentcore', 'react')?.href)
      .toBe('/docs/react/runtimes/aws-strands/agentcore');
    expect(getDocumentVariant('chat/components/chat', 'react')?.title).toBe('Chat');
    expect(getDocumentVariant('chat/components/chat', 'angular')?.title).toBe('ChatComponent');
    const lessons = (scope: 'angular' | 'react') =>
      variants.filter(doc => doc.scope === scope && doc.lessonId).map(doc => doc.id);
    expect(lessons('react')).toEqual(lessons('angular'));
    expect(lessons('react')).toHaveLength(41);
    expect(getDocumentVariant('chat/components/chat-message', 'react')).toMatchObject({
      source: 'react/chat/components/chat-message.mdx',
      apiEntrypointIds: ['react/chat'],
    });
    expect(getDocumentVariant('chat/components/chat-error', 'react')).toMatchObject({
      source: 'react/chat/components/chat-error.mdx',
      apiEntrypointIds: ['react/chat'],
    });
    expect(getDocumentVariant('chat/components/chat-error', 'angular')).toBeUndefined();
    expect(getDocumentVariant('chat/components/typing-indicator', 'react')).toMatchObject({
      source: 'react/chat/components/typing-indicator.mdx',
      apiEntrypointIds: ['react/chat'],
    });
    expect(getDocumentVariant('chat/components/typing-indicator', 'angular')).toBeUndefined();
    expect(getDocumentVariant('chat/components/scroll-bubble', 'react')).toMatchObject({
      source: 'react/chat/components/scroll-bubble.mdx',
      apiEntrypointIds: ['react/chat'],
    });
    expect(getDocumentVariant('chat/components/scroll-bubble', 'angular')).toBeUndefined();
    expect(new Set(variants.map(doc => doc.href)).size).toBe(variants.length);
    expect(new Set(variants.map(doc => doc.source)).size).toBe(variants.length);
  });

  it('resolves exact framework variants without substituting Angular for missing React', () => {
    expect(getDocumentVariant('langgraph/guides/streaming', 'react')).toMatchObject({
      scope: 'react', source: 'react/langgraph/guides/streaming.mdx',
      href: '/docs/react/langgraph/guides/streaming',
    });
    expect(getDocumentVariant('langgraph/concepts/angular-signals', 'react')).toBeUndefined();
    expect(resolveNarrativeDocument('/docs/react/langgraph/concepts/angular-signals')).toBeUndefined();
    expect(resolveNarrativeDocument('/docs/langgraph/guides/streaming?frontend=react')).toBeUndefined();
    expect(resolveNarrativeDocument('/docs/angular/langgraph/guides/streaming?frontend=react')?.scope).toBe('angular');
  });

  it('includes shared middleware, the trajectory judge and the A2UI archive once in both inventories', () => {
    const shared = getNarrativeDocuments('shared');
    expect(shared.filter(doc => doc.library === 'middleware')).toHaveLength(4);
    expect(shared.filter(doc => doc.library !== 'middleware').map(doc => doc.id).sort())
      .toEqual(['a2ui/reference/sdk-0-4-0', 'langgraph/guides/trajectory-judge']);
    for (const doc of shared) {
      expect(doc.href).toBe(`/docs/shared/${doc.id}`);
      expect(getDocumentVariant(doc.id, 'angular')).toBeUndefined();
      expect(getDocumentVariant(doc.id, 'react')).toBeUndefined();
    }
    for (const framework of ['angular', 'react'] as const) {
      const docs = getFrameworkDocuments(framework);
      expect(docs.filter(doc => doc.scope === 'shared')).toEqual(shared);
      expect(docs.every(doc => doc.scope === framework || doc.scope === 'shared')).toBe(true);
      expect(new Set(docs.map(doc => doc.id)).size).toBe(docs.length);
    }
  });

  it('registers the React onboarding and component counterparts without inventing runnable or Angular API associations', () => {
    const topics = [
      ...['introduction', 'installation', 'quickstart'].map(slug => `langgraph/getting-started/${slug}`),
      ...['agent-contract', 'conversation-turns', 'state-management'].map(slug => `langgraph/concepts/${slug}`),
      ...['introduction', 'installation', 'quickstart'].map(slug => `chat/getting-started/${slug}`),
      ...['chat', 'chat-message-list', 'chat-popup', 'chat-reasoning', 'chat-sidebar', 'chat-sidenav'].map(slug => `chat/components/${slug}`),
      ...['layout-modes', 'markdown', 'lifecycle', 'error-handling'].map(slug => `chat/guides/${slug}`),
      ...['introduction', 'quickstart'].map(slug => `ag-ui/getting-started/${slug}`),
      'ag-ui/concepts/architecture',
      ...['introduction', 'quickstart'].map(slug => `render/getting-started/${slug}`),
      ...['events', 'lifecycle'].map(slug => `render/guides/${slug}`),
    ];
    expect(topics).toHaveLength(26);
    for (const topic of topics) {
      const angular = getDocumentVariant(topic, 'angular')!;
      const react = getDocumentVariant(topic, 'react')!;
      expect(react, topic).toMatchObject({ id: topic, scope: 'react', order: angular.order });
      expect(resolveNarrativeDocument(react.href), topic).toEqual(react);
      expect(react.lessonId, topic).toBeUndefined();
      expect(react.apiEntrypointIds?.some(id => id.startsWith('angular')), topic).not.toBe(true);
    }
  });

  it('gives every variant a real source, complete metadata and deterministic navigation order', () => {
    for (const doc of getNarrativeDocuments()) {
      expect(doc.title.trim(), doc.id).not.toBe('');
      expect(doc.description.trim(), doc.id).not.toBe('');
      expect(Number.isInteger(doc.order), doc.id).toBe(true);
      expect(doc.source, doc.id).toBe(`${doc.scope}/${doc.id}.mdx`);
      expect(fs.existsSync(path.join(contentRoot, doc.source)), doc.source).toBe(true);
      expect(resolveNarrativeDocument(doc.href)).toEqual(doc);
    }
  });

  it('starts with honest build-first quickstarts independently of runnable capabilities', () => {
    for (const framework of ['angular', 'react'] as const) {
      expect(getDocumentVariant('getting-started/introduction', framework)).toBeUndefined();
      const doc = getDocumentVariant('getting-started/quickstart', framework)!;
      expect(doc.library).toBeNull();
      expect(doc.href).toBe(`/docs/${framework}/getting-started/quickstart`);
      expect(getFrameworkDocuments(framework)[0]).toEqual(doc);
      expect(doc).not.toHaveProperty('capabilityId');
      const source = fs.readFileSync(path.join(contentRoot, doc.source), 'utf8');
      expect(source).toContain(framework === 'react'
        ? '/docs/react/langgraph/getting-started/quickstart'
        : '/docs/angular/langgraph/getting-started/quickstart');
      if (framework === 'react') {
        expect(source).toContain('/docs/react/chat/getting-started/installation');
        expect(source).not.toMatch(/npm (?:install|i) @threadplane\/react/);
      }
    }
  });

  it.each(['angular', 'react'] as const)('embeds the native gallery on the %s A2UI guide', (framework) => {
    const doc = getDocumentVariant('a2ui/guides/component-gallery', framework)!;
    expect(doc.href).toBe(`/docs/${framework}/a2ui/guides/component-gallery`);
    expect(findDocsPage('a2ui', 'guides', 'component-gallery')?.title).toBe(doc.title);
    expect(doc.lessonId).toBeUndefined();
    expect(doc.apiEntrypointIds).toContain(`${framework}/a2ui`);
    const source = fs.readFileSync(path.join(contentRoot, doc.source), 'utf8');
    expect(source).toContain('<ComponentGallery library="a2ui" />');
    expect(source).toContain('/docs/galleries/a2ui');
    expect(source).toContain(`/docs/${framework}/chat/a2ui/catalog`);
  });

  it.each(['angular', 'react'] as const)('connects the %s Chat gallery to its guide and API', framework => {
    const doc = getDocumentVariant('chat/guides/component-gallery', framework);
    if (!doc) throw new Error(`Missing ${framework} Chat guide`);
    expect(doc.href).toBe(`/docs/${framework}/chat/guides/component-gallery`);
    expect(findDocsPage('chat', 'guides', 'component-gallery')?.title).toBe(doc.title);
    expect(doc.apiEntrypointIds).toContain(`${framework}/chat`);
    const source = fs.readFileSync(path.join(contentRoot, doc.source), 'utf8');
    expect(source).toContain('<ComponentGallery library="chat" />');
    expect(source).toContain('/docs/galleries/chat');
  });

  it.each(['angular', 'react'] as const)('connects the %s json-render gallery to its guide and API', framework => {
    const doc = getDocumentVariant('render/guides/component-gallery', framework);
    if (!doc) throw new Error(`Missing ${framework} json-render guide`);
    expect(doc.href).toBe(`/docs/${framework}/render/guides/component-gallery`);
    expect(findDocsPage('render', 'guides', 'component-gallery')?.title).toBe(doc.title);
    expect(doc.apiEntrypointIds).toContain(`${framework}/render`);
    const source = fs.readFileSync(path.join(contentRoot, doc.source), 'utf8');
    expect(source).toContain('<ComponentGallery library="render" />');
    expect(source).toContain('/docs/galleries/json-render');
  });

  it('offers the same workbench journey in each framework with honest runnable links', () => {
    for (const framework of ['angular', 'react'] as const) {
      const doc = getDocumentVariant('getting-started/workbench', framework)!;
      expect(doc?.href).toBe(`/docs/${framework}/getting-started/workbench`);
      expect(doc.lessonId).toBeUndefined();
      const source = fs.readFileSync(path.join(contentRoot, doc.source), 'utf8');
      expect(source).toContain(`<LearningWorkbench framework="${framework}"`);
      expect(source).not.toContain('<DocsDemoVideo');
      expect(source.indexOf('<LearningWorkbench')).toBeLessThan(source.indexOf('\n## '));
      expect(source).toContain(`/docs/${framework}/langgraph/guides/streaming`);
      expect(source).toContain('fixture');
      const quickstart = getDocumentVariant('getting-started/quickstart', framework)!;
      expect(fs.readFileSync(path.join(contentRoot, quickstart.source), 'utf8')).toContain(doc.href);
    }
  });
});


it('validates optional lesson and API associations without requiring a lesson', () => {
  const lessons = [...capabilityModules, ...frontendCapabilityModules];
  for (const doc of getNarrativeDocuments()) {
    if (doc.lessonId) {
      const lesson = lessons.find(lesson => lesson.id === doc.lessonId);
      expect(lesson, doc.href).toBeDefined();
      expect(lesson?.docsPath, doc.href).toBe(doc.href);
      expect(lesson?.frontend ?? 'angular', doc.href).toBe(doc.scope);
    }
    for (const id of doc.apiEntrypointIds ?? []) {
      const api = entrypoints.find(entry => entry.id === id);
      expect(api, doc.href).toBeDefined();
      expect([doc.scope, 'shared'], doc.href).toContain(api?.framework);
    }
  }
  expect(getDocumentVariant('getting-started/quickstart', 'react')?.lessonId).toBeUndefined();
});
