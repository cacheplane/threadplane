'use client';

import Link from 'next/link';
import {
  memo,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { DocsSelect } from '../DocsSelect';
import { apiEntrypointDescription } from '../../../lib/api-entrypoint-descriptions';
import {
  apiSymbolHref,
  filterApiSymbols,
  matchesApiFramework,
  unpackApiSymbols,
  type ApiEntrypoint,
  type ApiSymbolListing,
  type PackedApiSymbols,
} from '../../../lib/api-reference-model';
import { resolveApiEntrypoints } from '../../../lib/api-entrypoints';
import {
  API_SCOPES,
  apiRouteScope,
  useApiScope,
  type ApiScope,
} from './use-api-scope';

interface ApiIndexProps {
  /** Listings, not the generated index: every field here reaches the browser. */
  index: { entrypoints: ApiEntrypoint[]; symbols: ApiSymbolListing[] };
  entrypointId?: string;
  standalone?: boolean;
  defaultView?: 'entrypoints' | 'symbols';
}

/**
 * The index as a page sends it: import paths by id, or left out when it is
 * all of them, and listings packed. Plain records are accepted as they are.
 */
export interface ApiIndexViewProps extends Omit<ApiIndexProps, 'index'> {
  index: {
    entrypoints?: readonly (ApiEntrypoint | string)[];
    symbols: readonly ApiSymbolListing[] | PackedApiSymbols;
  };
}

const isPacked = (
  symbols: readonly ApiSymbolListing[] | PackedApiSymbols
): symbols is PackedApiSymbols => Array.isArray(symbols[0]);

/** Searchable SDK index; deprecated and unpublished declarations stay visible. */
export function ApiIndexView({ index: sent, ...rest }: ApiIndexViewProps) {
  const entrypoints = useMemo(
    () => resolveApiEntrypoints(sent.entrypoints),
    [sent.entrypoints]
  );
  const symbols = useMemo(
    () =>
      isPacked(sent.symbols)
        ? unpackApiSymbols<ApiSymbolListing>(sent.symbols)
        : (sent.symbols as ApiSymbolListing[]),
    [sent.symbols]
  );
  const index = useMemo(
    () => ({ entrypoints, symbols }),
    [entrypoints, symbols]
  );
  const props: ApiIndexProps = { ...rest, index };
  if (!props.standalone) return <ApiIndexContent {...props} />;
  const initialScope = props.entrypointId
    ? apiRouteScope(props.index.entrypoints, apiSymbolHref(props.entrypointId))
    : 'all';
  return (
    <Suspense fallback={<ApiIndexContent {...props} scope={initialScope} />}>
      <StandaloneApiIndex {...props} />
    </Suspense>
  );
}

function StandaloneApiIndex(props: ApiIndexProps) {
  const { scope, chooseScope } = useApiScope(props.index.entrypoints);
  return (
    <ApiIndexContent {...props} scope={scope} onScopeChange={chooseScope} />
  );
}

function ApiIndexContent({
  index,
  entrypointId,
  defaultView = 'entrypoints',
  scope,
  onScopeChange,
}: ApiIndexProps & {
  scope?: ApiScope;
  onScopeChange?: (scope: ApiScope) => void;
}) {
  const [query, setQuery] = useState('');
  const [localScope, setLocalScope] = useState<ApiScope>('all');
  const framework = scope ?? localScope;
  const [entrypoint, setEntrypoint] = useState(entrypointId ?? '');
  const [kind, setKind] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const entries = index.entrypoints.filter((entry) =>
    matchesApiFramework(entry.framework, framework)
  );
  const effectiveEntrypoint = entries.some((entry) => entry.id === entrypoint)
    ? entrypoint
    : '';
  const kinds = useMemo(() => {
    const available = filterApiSymbols(index.symbols, index.entrypoints, {
      framework,
    });
    return [...new Set(available.map((symbol) => symbol.kind))].sort();
  }, [framework, index]);
  const effectiveKind = kinds.includes(kind) ? kind : '';
  useEffect(() => {
    if (kind && !effectiveKind) setKind('');
  }, [kind, effectiveKind]);
  useEffect(() => {
    if (
      entrypoint &&
      !index.entrypoints.some(
        (entry) =>
          entry.id === entrypoint &&
          matchesApiFramework(entry.framework, framework)
      )
    )
      setEntrypoint('');
  }, [framework, entrypoint, index.entrypoints]);
  const changeFramework = (value: ApiScope) => {
    if (
      !index.entrypoints.some(
        (entry) =>
          entry.id === entrypoint && matchesApiFramework(entry.framework, value)
      )
    )
      setEntrypoint('');
    if (onScopeChange) onScopeChange(value);
    else setLocalScope(value);
  };
  const reset = () => {
    setQuery('');
    setEntrypoint(entrypointId ?? '');
    setKind('');
    searchRef.current?.focus();
    // Keep the chosen framework and package context when clearing a search.
  };
  const changedEntry = effectiveEntrypoint !== (entrypointId ?? '');
  const filterCount =
    Number(framework !== 'all') +
    Number(Boolean(effectiveEntrypoint && changedEntry)) +
    Number(Boolean(effectiveKind));
  const symbols = filterApiSymbols(index.symbols, index.entrypoints, {
    query,
    framework,
    entrypoint: effectiveEntrypoint,
    kind: effectiveKind,
  });
  const showSymbols = Boolean(
    defaultView === 'symbols' ||
      entrypointId ||
      query.trim() ||
      effectiveEntrypoint ||
      effectiveKind
  );
  const resultCount = showSymbols ? symbols.length : entries.length;
  return (
    <div className="api-reference-index">
      <div className="api-reference-filters">
        <div className="api-reference-search-row">
          <label className="api-reference-query">
            Find an API
            <input
              className="ph-no-capture"
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name or import path…"
            />
          </label>
          <button
            type="button"
            className="api-reference-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls={filtersId}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            Filters
            {filterCount ? (
              <span className="api-reference-filter-count">{filterCount}</span>
            ) : null}
          </button>
        </div>
        <div
          id={filtersId}
          className="api-reference-secondary-filters"
          data-open={filtersOpen}
        >
          <DocsSelect
            label="Framework"
            value={framework}
            onChange={changeFramework}
            options={API_SCOPES.filter(
              (item) =>
                item.value === 'all' ||
                index.entrypoints.some(
                  (entry) => entry.framework === item.value
                )
            )}
          />
          <DocsSelect
            label="Import path"
            value={effectiveEntrypoint}
            onChange={setEntrypoint}
            options={[
              { value: '', label: 'All imports' },
              ...entries.map((entry) => ({
                value: entry.id,
                label: entry.importPath,
              })),
            ]}
          />
          <DocsSelect
            label="Kind"
            value={effectiveKind}
            onChange={setKind}
            options={[
              { value: '', label: 'All kinds' },
              ...kinds.map((item) => ({ value: item, label: item })),
            ]}
          />
        </div>
      </div>
      <div className="api-reference-results-toolbar">
        <p
          className="api-reference-result-count"
          role="status"
          aria-live="polite"
        >
          {resultCount}{' '}
          {showSymbols
            ? resultCount === 1
              ? 'API'
              : 'APIs'
            : resultCount === 1
            ? 'entrypoint'
            : 'entrypoints'}
          {framework !== 'all'
            ? ` · ${API_SCOPES.find((item) => item.value === framework)?.label}`
            : ''}
        </p>
        {query || kind || changedEntry ? (
          <button type="button" onClick={reset}>
            Clear filters
          </button>
        ) : null}
      </div>
      {showSymbols && symbols.length === 0 ? (
        <div className="api-reference-empty">
          <p>No APIs match these filters.</p>
          <p>Try another name or clear the search and filters.</p>
        </div>
      ) : null}
      {!showSymbols ? (
        <div className="api-reference-entrypoint-grid">
          {entries.map((entry) => {
            const count = index.symbols.filter(
              (symbol) => symbol.entrypointId === entry.id
            ).length;
            return (
              <section className="api-reference-entrypoint-card" key={entry.id}>
                <h2>
                  <Link href={apiSymbolHref(entry.id)}>{entry.importPath}</Link>
                </h2>
                <p>{apiEntrypointDescription(entry)}</p>
                <div className="api-reference-entrypoint-meta">
                  <span className="api-reference-badge">{entry.framework}</span>
                  {entry.status === 'development' ? (
                    <span
                      className="api-reference-badge"
                      data-status="development"
                    >
                      Unpublished
                    </span>
                  ) : (
                    <span className="api-reference-version">
                      v{entry.version}
                    </span>
                  )}
                  <span>
                    {count} {count === 1 ? 'export' : 'exports'}
                  </span>
                </div>
              </section>
            );
          })}
        </div>
      ) : null}
      {showSymbols && (
        <SymbolResults
          key={JSON.stringify([
            framework,
            effectiveEntrypoint,
            effectiveKind,
            query,
          ])}
          entries={entries}
          symbols={symbols}
          incremental={Boolean(query.trim() || effectiveKind || changedEntry)}
        />
      )}
    </div>
  );
}

// A single character can match every @threadplane import. Paint the first
// results immediately, then finish in small batches once typing pauses.
// New filters remount this list, cancelling work for the previous query.
// Unfiltered package pages keep their complete server-rendered lists.
const RESULT_BATCH = 64;

function SymbolResults({
  entries,
  symbols,
  incremental,
}: {
  entries: ApiEntrypoint[];
  symbols: ApiSymbolListing[];
  incremental: boolean;
}) {
  const [limit, setLimit] = useState(RESULT_BATCH);
  useEffect(() => {
    if (!incremental || limit >= symbols.length) return;
    const append = () => setLimit((n) => n + RESULT_BATCH);
    if (limit === RESULT_BATCH) {
      const timer = window.setTimeout(append, 150);
      return () => window.clearTimeout(timer);
    }
    const frame = window.requestAnimationFrame(append);
    return () => window.cancelAnimationFrame(frame);
  }, [incremental, limit, symbols.length]);

  const groups = useMemo(() => {
    const byEntry = new Map<string, ApiSymbolListing[]>();
    for (const symbol of symbols) {
      const group = byEntry.get(symbol.entrypointId);
      if (group) group.push(symbol);
      else byEntry.set(symbol.entrypointId, [symbol]);
    }
    return byEntry;
  }, [symbols]);

  let remaining = incremental ? limit : symbols.length;
  return entries.map((entry) => {
    const group = groups.get(entry.id);
    if (!group || remaining === 0) return null;
    const items = group.slice(0, remaining);
    remaining -= items.length;
    return (
      <section className="api-reference-package" key={entry.id}>
        <header>
          <h2>
            <Link href={apiSymbolHref(entry.id)}>{entry.importPath}</Link>
          </h2>
          <span className="api-reference-badge">{entry.framework}</span>
          {entry.status === 'development' ? (
            <span className="api-reference-badge" data-status="development">
              Unpublished
            </span>
          ) : (
            <span className="api-reference-version">v{entry.version}</span>
          )}
        </header>
        <ul className="api-reference-symbols">
          {items.map((symbol) => (
            <SymbolRow key={symbol.href} symbol={symbol} />
          ))}
        </ul>
      </section>
    );
  });
}

const SymbolRow = memo(function SymbolRow({
  symbol,
}: {
  symbol: ApiSymbolListing;
}) {
  return (
    <li>
      <Link href={symbol.href}>{symbol.name}</Link>
      <span className="api-reference-badge">{symbol.kind}</span>
      {symbol.isDeprecated ? (
        <span className="api-reference-badge" data-status="deprecated">
          Deprecated
        </span>
      ) : null}
    </li>
  );
});
