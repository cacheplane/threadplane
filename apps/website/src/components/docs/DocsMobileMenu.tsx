'use client';

import {
  Suspense,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, Search } from 'lucide-react';
import { useDocsFramework } from '../../lib/use-docs-framework';
import { NAV_TRIGGERS, TALK_TO_US_HREF } from '../shared/nav-config';
import { resolveApiEntrypoints } from '../../lib/api-entrypoints';
import { GITHUB_REPO_URL } from '../../lib/positioning';
import type { DocsControlPlaneProps } from './DocsControlPlane';
import { DocsMobileGuides } from './DocsMobileGuides';
import { FrameworkSelector } from './FrameworkSelector';
import { ApiNavigation } from './api/ApiNavigation';
import { ApiScopePicker } from './api/ApiScopePicker';
import { useApiScope } from './api/use-api-scope';

type Tab = 'guides' | 'api';
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'guides', label: 'Guides' },
  { id: 'api', label: 'API' },
];

const DEMOS_HREF = '/docs/examples';
// The pricing link is read from the site header's own configuration.
const PRICING_HREF =
  NAV_TRIGGERS.find(
    (trigger): trigger is Extract<typeof trigger, { kind: 'link' }> =>
      trigger.kind === 'link' && trigger.id === 'pricing'
  )?.href ?? '/pricing';

function ApiScopeControl({
  apiContext,
}: {
  apiContext: NonNullable<DocsControlPlaneProps['apiContext']>;
}) {
  const entrypoints = useMemo(
    () => resolveApiEntrypoints(apiContext.entrypoints),
    [apiContext.entrypoints]
  );
  const { scope, chooseScope } = useApiScope(entrypoints, apiContext.activeHref);
  return <ApiScopePicker value={scope} onChange={chooseScope} />;
}

/**
 * The docs menu on phones: search first, a Guides / API switch, one level per
 * screen, and a pinned footer with the framework control and site links. The
 * caller decides it is on a phone and renders this in place of the sidebar.
 */
export function DocsMobileMenu({
  activeLibrary,
  activeSection,
  activeSlug,
  apiContext,
  scope,
  documentId,
  frameworkTargets,
  frameworkSelector,
  onNavigate,
  onSearchHandoff,
  resolveHref = (href) => href,
}: DocsControlPlaneProps & {
  frameworkSelector?: ReactNode;
  onNavigate?: () => void;
  onSearchHandoff?: () => void;
  resolveHref?: (href: string) => string;
}) {
  const pathname = usePathname();
  const framework = useDocsFramework(pathname);
  const [tab, setTab] = useState<Tab>(apiContext ? 'api' : 'guides');
  const id = useId();
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({
    guides: null,
    api: null,
  });

  const selectTab = (next: Tab, focus = false) => {
    setTab(next);
    if (focus) tabRefs.current[next]?.focus();
  };
  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((item) => item.id === tab);
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? (index + 1) % TABS.length
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? (index - 1 + TABS.length) % TABS.length
        : event.key === 'Home'
        ? 0
        : event.key === 'End'
        ? TABS.length - 1
        : -1;
    if (next < 0) return;
    event.preventDefault();
    selectTab(TABS[next].id, true);
  };

  return (
    <div className="docs-mobile-menu" data-docs-mobile-menu data-mobile>
      <button
        type="button"
        className="docs-control-plane-search-trigger"
        onClick={() => onSearchHandoff?.()}
      >
        <span className="docs-control-plane-search-inner">
          <Search size={16} aria-hidden="true" />
          <span className="docs-control-plane-search-label">Search docs and API</span>
        </span>
      </button>

      <div
        role="tablist"
        aria-label="Browse"
        className="docs-mobile-menu-tabs"
        onKeyDown={onTabKeyDown}
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            ref={(element) => {
              tabRefs.current[item.id] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`${id}-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => selectTab(item.id)}
          >
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="docs-mobile-menu-panels">
        {TABS.map((item) => (
          <div
            key={item.id}
            role="tabpanel"
            id={`${id}-panel-${item.id}`}
            aria-labelledby={`${id}-tab-${item.id}`}
            className="docs-mobile-menu-panel"
            // The scroller for both levels; they manage its offset on level changes.
            data-docs-mobile-scroller
            hidden={tab !== item.id}
          >
            {tab !== item.id ? null : item.id === 'guides' ? (
              <DocsMobileGuides
                framework={framework}
                // An API page has no guide library to open at.
                activeLibrary={apiContext ? null : activeLibrary}
                activeSection={activeSection}
                activeSlug={activeSlug}
                onNavigate={onNavigate}
                resolveHref={resolveHref}
              />
            ) : apiContext ? (
              <ApiNavigation
                {...apiContext}
                mobile
                onNavigate={onNavigate}
                resolveHref={resolveHref}
              />
            ) : (
              <Link
                href={resolveHref('/docs/api')}
                className="docs-mobile-row"
                data-workspace-navigation-link
                onClick={onNavigate}
              >
                <span className="docs-mobile-row-label">API reference</span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            )}
          </div>
        ))}
      </div>

      <footer className="docs-mobile-menu-footer">
        <div className="docs-mobile-menu-footer-primary">
          <div className="docs-mobile-menu-footer-picker">
            {apiContext ? (
              <Suspense fallback={null}>
                <ApiScopeControl apiContext={apiContext} />
              </Suspense>
            ) : (
              frameworkSelector ?? (
                <FrameworkSelector
                  scope={scope}
                  documentId={documentId}
                  targets={frameworkTargets}
                  onNavigate={onNavigate}
                />
              )
            )}
          </div>
          <Link
            href={resolveHref(TALK_TO_US_HREF)}
            className="docs-mobile-menu-footer-cta"
            onClick={onNavigate}
          >
            Talk to Us
          </Link>
        </div>
        <div className="docs-mobile-menu-footer-links">
          <Link
            href={resolveHref(DEMOS_HREF)}
            data-workspace-navigation-link
            onClick={onNavigate}
          >
            Demos
          </Link>
          <Link href={resolveHref(PRICING_HREF)} onClick={onNavigate}>
            Pricing
          </Link>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onNavigate}
          >
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
