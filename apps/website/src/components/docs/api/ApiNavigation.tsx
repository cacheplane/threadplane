'use client';

import Link from 'next/link';
import { Suspense, useMemo } from 'react';
import { ApiNavigationWindow } from './ApiNavigationWindow';
import {
  apiSymbolHref,
  matchesApiFramework,
  unpackApiSymbols,
  type ApiEntrypoint,
  type ApiNavigationSymbol,
  type PackedApiSymbols,
} from '../../../lib/api-reference-model';
import { resolveApiEntrypoints } from '../../../lib/api-entrypoints';
import { ApiScopePicker } from './ApiScopePicker';
import { apiRouteScope, useApiScope, type ApiScope } from './use-api-scope';

export interface ApiNavigationProps {
  /** Left out by a page: the browser already holds every import path. */
  entrypoints?: ApiEntrypoint[];
  /** A page sends these packed; see `packApiSymbols`. */
  symbols: ApiNavigationSymbol[] | PackedApiSymbols;
  /**
   * Set when `symbols` holds this import path's exports only, as on a symbol
   * page. The sidebar loads the others when the visitor browses away from it.
   */
  symbolsEntrypointId?: string;
  activeHref: string;
}

type NavigationHandlers = {
  onNavigate?: () => void;
  resolveHref?: (href: string) => string;
  /** Phone menu: the host owns scope and search, so this renders the tree only. */
  mobile?: boolean;
};
type NavigationProps = Omit<ApiNavigationProps, 'entrypoints' | 'symbols'> &
  NavigationHandlers & {
    entrypoints: ApiEntrypoint[];
    symbols: ApiNavigationSymbol[];
  };

const isPacked = (
  symbols: ApiNavigationSymbol[] | PackedApiSymbols
): symbols is PackedApiSymbols => Array.isArray(symbols[0]);

const libraryNames: Record<string, string> = {
  'ag-ui': 'AG-UI',
  a2ui: 'A2UI',
  angular: 'Angular',
  react: 'React',
  chat: 'Chat',
  content: 'Content',
  core: 'Core',
  langgraph: 'LangGraph',
  middleware: 'Middleware',
  render: 'Render',
  telemetry: 'Telemetry',
};

/** Generated import-path tree shared by desktop and mobile docs navigation. */
export function ApiNavigation({
  entrypoints: sentEntrypoints,
  symbols: sentSymbols,
  ...rest
}: ApiNavigationProps & NavigationHandlers) {
  const entrypoints = useMemo(
    () => resolveApiEntrypoints(sentEntrypoints),
    [sentEntrypoints]
  );
  const symbols = useMemo(
    () =>
      isPacked(sentSymbols)
        ? unpackApiSymbols<ApiNavigationSymbol>(sentSymbols)
        : sentSymbols,
    [sentSymbols]
  );
  const props: NavigationProps = { ...rest, entrypoints, symbols };
  return (
    <Suspense
      fallback={
        <ApiNavigationContent
          {...props}
          scope={apiRouteScope(props.entrypoints, props.activeHref)}
        />
      }
    >
      <ScopedApiNavigation {...props} />
    </Suspense>
  );
}

function ScopedApiNavigation(props: NavigationProps) {
  const { scope, chooseScope } = useApiScope(
    props.entrypoints,
    props.activeHref
  );
  return (
    <ApiNavigationContent
      {...props}
      scope={scope}
      onScopeChange={chooseScope}
    />
  );
}

function ApiNavigationContent({
  entrypoints,
  symbols,
  symbolsEntrypointId,
  activeHref,
  onNavigate,
  resolveHref = (href) => href,
  mobile,
  scope,
  onScopeChange,
}: NavigationProps & {
  scope: ApiScope;
  onScopeChange?: (scope: ApiScope) => void;
}) {
  const groups = new Map<string, ApiEntrypoint[]>();
  for (const entry of entrypoints.filter((item) =>
    matchesApiFramework(item.framework, scope)
  )) {
    const family = entry.docLibrary ?? entry.packageName;
    groups.set(family, [...(groups.get(family) ?? []), entry]);
  }
  const libraries = [...groups]
    .map(([id, entries]) => ({
      id,
      label: libraryNames[id] ?? id,
      entries,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const activeEntry = entrypoints
    .filter(
      (entry) =>
        activeHref === apiSymbolHref(entry.id) ||
        activeHref.startsWith(`${apiSymbolHref(entry.id)}/`)
    )
    .sort((a, b) => b.id.length - a.id.length)[0];
  return (
    <>
      {onScopeChange && !mobile ? (
        <ApiScopePicker value={scope} onChange={onScopeChange} />
      ) : null}
      <nav className="api-reference-navigation" aria-label="API reference">
        {!mobile && (
        <div className="api-navigation-shortcuts">
          <Link
            href={resolveHref('/docs/api')}
            onClick={onNavigate}
            aria-current={activeHref === '/docs/api' ? 'page' : undefined}
          >
            All APIs
          </Link>
          <Link href={resolveHref('/docs')} onClick={onNavigate}>
            Guides and examples
          </Link>
        </div>
        )}
        <ApiNavigationWindow
          key={`${scope}:${activeHref}`}
          libraries={libraries}
          symbols={symbols}
          symbolsEntrypointId={symbolsEntrypointId}
          activeEntryId={activeEntry?.id}
          activeHref={activeHref}
          resolveHref={resolveHref}
          onNavigate={onNavigate}
          mobile={mobile}
        />
      </nav>
    </>
  );
}
