// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { AgUiArchitecturePipeline } from './AgUiArchitecturePipeline';
import { A2uiMessageFlow } from './A2uiMessageFlow';
import { RenderHowItFits } from './RenderHowItFits';
import { RenderVsA2ui } from './RenderVsA2ui';
import { MiddlewareHowItFits } from './MiddlewareHowItFits';

/**
 * Compositions are hand-placed layouts; the spec guards that each mounts,
 * is labeled for screen readers, and names its load-bearing packages.
 * Later tasks append one describe block per composition.
 */
describe('AgUiArchitecturePipeline', () => {
  it('mounts with an accessible label and the pipeline stages', () => {
    const { container } = render(<AgUiArchitecturePipeline />);
    expect(container.querySelector('svg[role="img"]')?.getAttribute('aria-label')).toBeTruthy();
    const titles = Array.from(container.querySelectorAll('.tp-network-title')).map((t) => t.textContent);
    expect(titles).toContain('@threadplane/ag-ui');
    expect(container.textContent).toContain('createSession()');
  });
});

describe('A2uiMessageFlow', () => {
  it('mounts and names the parser and surface store stages', () => {
    const { container } = render(<A2uiMessageFlow />);
    expect(container.querySelector('svg[role="img"]')).not.toBeNull();
    const titles = Array.from(container.querySelectorAll('.tp-diagram-title')).map((t) => t.textContent);
    expect(titles).toContain('createA2uiMessageReader()');
    expect(titles).toContain('createA2uiSurfaces()');
  });

  it('accents only the content message reader stage', () => {
    const { container } = render(<A2uiMessageFlow />);
    const accented = Array.from(container.querySelectorAll('g.tp-diagram-node[data-tone="accent"]'));
    expect(accented).toHaveLength(1);
    expect(accented[0]?.querySelector('.tp-diagram-eyebrow')?.textContent).toBe('@THREADPLANE/CONTENT/A2UI');
    expect(accented[0]?.querySelector('.tp-diagram-title')?.textContent).toBe('createA2uiMessageReader()');
  });
});

describe('RenderHowItFits', () => {
  it('mounts and shows the spec-to-components pipeline', () => {
    const { container } = render(<RenderHowItFits />);
    const titles = Array.from(container.querySelectorAll('.tp-diagram-title')).map((t) => t.textContent);
    expect(titles).toContain('@threadplane/angular/render');
  });

  it('traces the chart type and data path through the React renderer', () => {
    const { container } = render(<RenderHowItFits framework="react" />);
    const titles = Array.from(container.querySelectorAll('.tp-diagram-title')).map((t) => t.textContent);
    expect(titles).toEqual(['BarChart', 'elements.trend', '/delays', '@threadplane/react/render', 'BarChart']);
    expect(container.querySelector('.tp-diagram-pill')?.textContent).toBe('label + values');
    expect(container.querySelectorAll('path.tp-diagram-edge[marker-end]')).toHaveLength(4);
  });
});

describe('RenderVsA2ui', () => {
  it('mounts and shows both packages under chat', () => {
    const { container } = render(<RenderVsA2ui />);
    const titles = Array.from(container.querySelectorAll('.tp-diagram-title')).map((t) => t.textContent);
    expect(titles).toContain('@threadplane/angular/render');
    expect(titles).toContain('@threadplane/a2ui');
    expect(titles).toContain('@threadplane/angular/chat');
  });

  it('accents exactly the two surface nodes and wires exactly four edges', () => {
    const { container } = render(<RenderVsA2ui />);
    const accented = container.querySelectorAll('g.tp-diagram-node[data-tone="accent"]');
    expect(accented).toHaveLength(2);
    const edges = container.querySelectorAll('path.tp-diagram-edge');
    expect(edges).toHaveLength(4);
    const titles = Array.from(container.querySelectorAll('.tp-diagram-title')).map((t) => t.textContent);
    expect(titles).toContain('Your Angular app');
  });
});

describe('MiddlewareHowItFits', () => {
  it('mounts and places the middleware between frontend and graph', () => {
    const { container } = render(<MiddlewareHowItFits />);
    const titles = Array.from(container.querySelectorAll('.tp-diagram-title')).map((t) => t.textContent);
    expect(titles).toContain('@threadplane/angular/chat');
    expect(titles).toContain('threadplane-middleware');
    expect(titles).toContain('Your LangGraph graph');
  });

  it('breaks the single edge around its pill and wires exactly three edges', () => {
    const { container } = render(<MiddlewareHowItFits />);
    expect(container.querySelectorAll('.tp-diagram-pill')).toHaveLength(1);
    expect(container.querySelectorAll('path.tp-diagram-edge')).toHaveLength(3);
  });
});
