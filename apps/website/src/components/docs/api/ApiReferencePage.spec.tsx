import { isValidElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiReferencePage } from './ApiReferencePage';
import { ApiPageActions } from '../PageActions';
import { WebsiteWorkspace } from '../../workspace/WebsiteWorkspace';
import {
  apiSourceUrl,
  readApiIndex,
  readApiSymbol,
} from '../../../lib/api-reference';

function find(node: ReactNode, match: (element: any) => boolean): any {
  if (Array.isArray(node))
    return node.map((child) => find(child, match)).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  return match(node) ? node : find(node.props.children, match);
}

const workspaceOf = (tree: ReactNode) =>
  find(tree, (element) => element.type === WebsiteWorkspace);
const actionsOf = (tree: ReactNode) =>
  find(
    workspaceOf(tree).props.pageActions,
    (element) => element.type === ApiPageActions
  );
const pills = (tree: ReactNode) =>
  find(
    workspaceOf(tree).props.docsSlot,
    (element) => element.props.className === 'api-reference-actions'
  );

describe('API reference page actions', () => {
  const index = readApiIndex();
  const symbol = index.symbols[0];
  afterEach(() => vi.unstubAllEnvs());

  it('hands the index page Markdown to the header menu, not the page body', async () => {
    const tree = await ApiReferencePage({});
    expect(actionsOf(tree).props.markdownUrl).toBe('/api/markdown/api');
    expect(actionsOf(tree).props.sourceUrl).toBeNull();
    expect(pills(tree)).toBeUndefined();
  });

  it('hands an entry-point page its own Markdown', async () => {
    const tree = await ApiReferencePage({ segments: [symbol.entrypointId] });
    expect(actionsOf(tree).props.markdownUrl).toBe(
      `/api/markdown/api/${symbol.entrypointId}`
    );
    expect(actionsOf(tree).props.sourceUrl).toBeNull();
    expect(pills(tree)).toBeUndefined();
  });

  it('hands a symbol page its Markdown and source', async () => {
    const revision = 'a'.repeat(40);
    vi.stubEnv('THREADPLANE_DOCS_BUILD_REVISION', revision);
    const documented = index.symbols.find(
      (item) =>
        apiSourceUrl(readApiSymbol(item.entrypointId, item.name)?.source) !==
        null
    );
    if (!documented) throw new Error('Expected a symbol with a source file');
    const tree = await ApiReferencePage({
      segments: [documented.entrypointId, documented.name],
    });
    const actions = actionsOf(tree);
    expect(actions.props.markdownUrl).toBe(
      `/api/markdown/api/${documented.entrypointId}/${encodeURIComponent(
        documented.name
      )}`
    );
    expect(actions.props.sourceUrl).toMatch(
      new RegExp(
        `^https://github\\.com/cacheplane/threadplane/blob/${revision}/.+#L\\d+$`
      )
    );
    expect(pills(tree)).toBeUndefined();
  });

  it('offers no source link when the build has no revision', async () => {
    vi.stubEnv('THREADPLANE_DOCS_BUILD_REVISION', '');
    const tree = await ApiReferencePage({
      segments: [symbol.entrypointId, symbol.name],
    });
    expect(actionsOf(tree).props.sourceUrl).toBeNull();
  });
});
