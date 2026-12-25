import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import {
  ApiModePanel,
  CodeModePanel,
  DocsModePanel,
  RunModePanel,
  RuntimeTargetProvider,
  WorkspaceProvider,
  WorkspaceShell,
  useRuntimeController,
  useWorkspace,
} from '../index';
import type {
  WorkspaceMode,
  WorkspaceResolution,
} from '@threadplane/cockpit-registry';

const resolution: WorkspaceResolution = {
  kind: 'docs-only',
  docsPath: '/docs/example',
  title: 'Example',
  unavailableReason: 'no-workspace-capability',
};

function WorkspaceReadout() {
  const workspace = useWorkspace();

  return (
    <span data-testid="workspace-readout">
      {workspace.activeMode}:{workspace.runtimeController.snapshot.phase}
    </span>
  );
}

function productionSourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return productionSourceFiles(path);
    if (!/\.tsx?$/.test(entry.name) || /\.spec\.tsx?$/.test(entry.name)) {
      return [];
    }
    return [path];
  });
}

function workspaceReactSourceRoot(): string {
  const workspacePath = resolve(process.cwd(), 'libs/workspace-react/src');
  return existsSync(workspacePath)
    ? workspacePath
    : resolve(process.cwd(), 'src');
}

describe('@threadplane/workspace-react public boundary', () => {
  it('renders provider, shell, and stable mode-panel placeholders', () => {
    const modes: readonly WorkspaceMode[] = ['Docs', 'Run', 'Code', 'API'];

    render(
      <RuntimeTargetProvider>
        <WorkspaceProvider
          resolution={resolution}
          presentation={{
            kind: 'docs-only',
            docsPath: resolution.docsPath,
            title: resolution.title,
            runnable: false,
          }}
          contentBundle={{
            codeFiles: {},
            codeSources: {},
            promptFiles: {},
            runtimeUrl: null,
            docSections: [],
          }}
          routePath={resolution.docsPath}
          requestedMode="docs"
          docsSlot={<article>workspace docs</article>}
          pushIdentity={vi.fn()}
          pushMode={vi.fn()}
          replaceMode={vi.fn()}
          getSessionId={() => 'public-boundary-session'}
        >
          <WorkspaceShell navigationTree={[]} manifest={[]} />
          <DocsModePanel resolution={resolution}>docs</DocsModePanel>
          <RunModePanel resolution={resolution}>run</RunModePanel>
          <CodeModePanel resolution={resolution}>code</CodeModePanel>
          <ApiModePanel resolution={resolution}>api</ApiModePanel>
          <WorkspaceReadout />
        </WorkspaceProvider>
      </RuntimeTargetProvider>
    );

    expect(screen.getByText('docs').dataset.workspaceMode).toBe('Docs');
    expect(screen.getByText('run').dataset.workspaceMode).toBe('Run');
    expect(screen.getByText('code').dataset.workspaceMode).toBe('Code');
    expect(screen.getByText('api').dataset.workspaceMode).toBe('API');
    expect(screen.getByTestId('workspace-readout').textContent).toBe(
      'Docs:not_configured'
    );
    expect(modes).toHaveLength(4);
    expect(useRuntimeController).toBeTypeOf('function');
  });

  it('does not import application-owned modules from production source', () => {
    const sourceRoot = workspaceReactSourceRoot();
    const source = productionSourceFiles(sourceRoot)
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n');

    expect(source).not.toMatch(
      /(?:from\s+|import\s*\()["'](?:@\/|[^"']*apps\/(?:website|cockpit))/
    );
  });

  it('keeps production source browser-safe and free of server content loaders', () => {
    const sourceRoot = workspaceReactSourceRoot();
    const source = productionSourceFiles(sourceRoot)
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n');

    expect(source).not.toMatch(
      /(?:from\s+|import\s*\()["'](?:node:|shiki(?:\/|["'])|marked(?:\/|["']))/
    );
    expect(source).not.toMatch(
      /\b(?:getContentBundle|resolveWorkspaceAssetPath|findWorkspaceRoot|renderMarkdown|extractTsDocSections|extractPyDocSections)\b/
    );
  });
});
