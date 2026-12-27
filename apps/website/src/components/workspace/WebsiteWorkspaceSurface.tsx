'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from 'react';
import {
  getCanonicalWebsiteWorkspaceHref,
  getWorkspaceDestinationPath,
  type WorkspaceMode,
  type WorkspaceResolution,
} from '@threadplane/cockpit-registry';
import type {
  NavigationProduct,
  WorkspacePresentation,
} from '@threadplane/cockpit-shell';
import {
  WorkspaceProvider,
  WorkspaceShell,
  readWorkspaceModeQuery,
  type RuntimeTerminalTransition,
  type TrackModeChange,
  type TrackNavigation,
  type TrackRuntimeAction,
  type TrackRuntimeTransition,
  type WorkspaceContextPaneRenderer,
  type WorkspaceCrumb,
} from '@threadplane/workspace-react';
import { GalleryCatalogSwitch } from '../docs/GalleryCatalogSwitch';
import galleries from '../../lib/docs-galleries.json';
import { ThemeProvider } from '@threadplane/ui-react';
import { useRouter } from 'next/navigation';
import { track } from '../../lib/analytics/client';
import { analyticsEvents } from '../../lib/analytics/events';
import {
  DocsContextContent,
  type DocsControlPlaneProps,
} from '../docs/DocsControlPlane';
import { WORKSPACE_PANEL_FOCUS_INTENT } from './workspace-panel-focus';
import { FrameworkSelector } from '../docs/FrameworkSelector';
import { DocsSearch } from '../docs/DocsSearch';
import type { DocsFramework } from '@threadplane/cockpit-registry';
import { isDocsReadingRoute, isFrameworkDocsRoute } from '../../lib/docs-presentation';
import {
  expandContentBundle,
  type WebsiteContentBundle,
} from '../../lib/workspace-content-bundle';

/*
 * The docs workspace surface: the shell, its mode/navigation/runtime wiring and
 * everything that reaches @threadplane/cockpit-registry. It is imported ONLY by
 * WebsiteWorkspace.tsx, the docs-route registrar, which hands it to the root
 * shell at registration. Never import it from WebsiteWorkspaceRoot.tsx or from
 * anything under app/layout.tsx: that ships the capability catalog to every
 * page on the site. e2e/home-bundle.spec.ts guards it.
 */

export interface WebsiteWorkspaceProps {
  readonly resolution: WorkspaceResolution;
  readonly presentation: WorkspacePresentation;
  /** Code files may arrive packed; see `browserContentBundle`. */
  readonly contentBundle: WebsiteContentBundle;
  readonly navigationTree: NavigationProduct[];
  readonly routePath: string;
  /** Test/alternate-host override. Website routes normally read this in-browser. */
  readonly requestedMode?: string | null;
  readonly docsSlot?: ReactNode;
  readonly runFallbackSlot?: ReactNode;
  readonly apiSlot?: ReactNode;
  readonly defaultMode?: WorkspaceMode;
  readonly framework?: DocsFramework;
  readonly docsContext?: DocsControlPlaneProps;
  /** Docs routes supply their own trail; workspace routes keep the derived one. */
  readonly contextTrail?: readonly WorkspaceCrumb[];
  /** `role="menuitem"` rows for this page, shown first in the header menu. */
  readonly pageActions?: ReactNode;
}

interface DiscoveredRouteMode {
  readonly routePath: string;
  readonly mode: string | null;
}

function readCurrentRouteMode(routePath: string): DiscoveredRouteMode | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  if (url.pathname !== new URL(routePath, url.origin).pathname) return null;
  return { routePath, mode: readWorkspaceModeQuery(url.searchParams) };
}

interface FrameworkNavigationIntent extends DiscoveredRouteMode {
  readonly sourcePath: string;
  readonly href: string;
}

const MODE_ANALYTICS: Record<WorkspaceMode, string> = {
  Docs: 'docs',
  Run: 'run',
  Code: 'code',
  API: 'api',
};

const RUNTIME_FRAME_TELEMETRY = {
  posthogToken: process.env.NEXT_PUBLIC_POSTHOG_TOKEN,
};

let workspaceSessionId: string | null = null;

function getWebsiteWorkspaceSessionId(): string {
  if (!workspaceSessionId) {
    workspaceSessionId = `website_workspace_${globalThis.crypto.randomUUID()}`;
  }
  return workspaceSessionId;
}

const trackNavigation: TrackNavigation = ({
  capability,
  category,
  fromCapability,
}) => {
  track(analyticsEvents.docsWorkspaceNavigation, {
    surface: 'docs',
    capability,
    category,
    from_capability: fromCapability,
  });
};

const trackModeChange: TrackModeChange = ({ capability, fromMode, toMode }) => {
  track(analyticsEvents.docsWorkspaceModeSwitched, {
    surface: 'docs',
    capability,
    from_mode: MODE_ANALYTICS[fromMode],
    to_mode: MODE_ANALYTICS[toMode],
  });
};

const trackRuntimeAction: TrackRuntimeAction = (event) => {
  track(analyticsEvents.docsWorkspaceRuntimeAction, {
    surface: 'docs',
    capability: event.capability,
    action: event.action,
    state_before: event.stateBefore,
    outcome: event.outcome,
  });
};

const trackRuntimeTransition: TrackRuntimeTransition = (
  transition: RuntimeTerminalTransition
) => {
  track(analyticsEvents.docsWorkspaceRuntimeStatusChanged, {
    surface: 'docs',
    capability: transition.capability,
    from_state: transition.fromState,
    to_state: transition.toState,
    ...(transition.elapsedMs === undefined
      ? {}
      : { elapsed_ms: transition.elapsedMs }),
    ...(transition.reasonCode === undefined
      ? {}
      : { reason_code: transition.reasonCode }),
  });
};

// The persistent header can add or replace the phone menu slot on navigation.
// Use it immediately when present, without a second synchronous shell render.
const readNavigationSlot = () =>
  document.querySelector('[data-workspace-navigation-slot]');
const serverNavigationSlot = () => null;
function subscribeNavigationSlot(notify: () => void) {
  const header = document.querySelector('nav[data-site-navigation]');
  if (!header || typeof MutationObserver === 'undefined') return () => undefined;
  const observer = new MutationObserver(notify);
  observer.observe(header, { childList: true, subtree: true });
  return () => observer.disconnect();
}

export function WebsiteWorkspaceSurface({
  resolution,
  presentation,
  contentBundle: sentContentBundle,
  navigationTree,
  routePath,
  requestedMode,
  docsSlot,
  runFallbackSlot,
  apiSlot,
  defaultMode = 'Docs',
  framework = 'angular',
  docsContext,
  contextTrail,
  pageActions,
}: WebsiteWorkspaceProps) {
  const contentBundle = useMemo(
    () => expandContentBundle(sentContentBundle),
    [sentContentBundle]
  );
  const readingLayout = isDocsReadingRoute(routePath);
  const toolbarLayout =
    readingLayout ||
    routePath.startsWith('/docs/api') ||
    routePath === '/docs/examples';
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const [frameworkNavigationPending, startFrameworkNavigation] =
    useTransition();
  const [frameworkNavigationIntent, setFrameworkNavigationIntent] =
    useState<FrameworkNavigationIntent | null>(null);
  const navigateFramework = useCallback(
    (href: string) => {
      const destination = new URL(href, window.location.origin);
      setFrameworkNavigationIntent({
        sourcePath: routePath,
        routePath: destination.pathname,
        href: `${destination.pathname}${destination.search}${destination.hash}`,
        mode: readWorkspaceModeQuery(destination.searchParams),
      });
      startFrameworkNavigation(() => routerRef.current.push(href));
    },
    [routePath]
  );
  // The layout mounts this surface after hydrating the server article. Start
  // in the requested panel so direct links don't rebuild a throwaway article.
  const [discoveredRouteMode, setDiscoveredRouteMode] =
    useState<DiscoveredRouteMode | null>(() =>
      requestedMode === undefined ? readCurrentRouteMode(routePath) : null
    );
  const discoveringMode =
    requestedMode === undefined && discoveredRouteMode?.routePath !== routePath;
  const routeMode =
    frameworkNavigationIntent?.routePath === routePath
      ? frameworkNavigationIntent.mode
      : requestedMode !== undefined
      ? requestedMode
      : discoveredRouteMode?.routePath === routePath
      ? discoveredRouteMode.mode
      : null;

  useLayoutEffect(() => {
    const intent = frameworkNavigationIntent;
    if (!intent) return;
    if (routePath !== intent.routePath) {
      if (routePath !== intent.sourcePath) setFrameworkNavigationIntent(null);
      return;
    }
    if (window.location.pathname !== intent.routePath) return;
    // A cached production route can restore the query from its first visit.
    // Keep this explicit selection authoritative without adding history or
    // navigating through that cache again. Later history visits remain free
    // to restore their own URL once this one-shot intent has been consumed.
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (current !== intent.href)
      window.history.replaceState(null, '', intent.href);
    setDiscoveredRouteMode({ routePath, mode: intent.mode });
    setFrameworkNavigationIntent(null);
  }, [frameworkNavigationIntent, routePath]);
  const modeHref = useCallback((href: string, preserveFragment = false) => {
    const url = new URL(href, 'https://threadplane.ai');
    if (preserveFragment) url.hash = window.location.hash;
    return `${url.pathname}${url.search}${url.hash}`;
  }, []);

  const canonicalModeHref = useCallback(
    (mode: WorkspaceMode) => {
      if (defaultMode === 'Docs')
        return getCanonicalWebsiteWorkspaceHref(resolution, mode);
      return mode === defaultMode
        ? routePath
        : `${routePath}?mode=${mode.toLowerCase()}`;
    },
    [resolution, defaultMode, routePath]
  );

  const synchronizeRouteMode = useCallback(
    (mode: string | null) => {
      if (requestedMode !== undefined) return;
      setDiscoveredRouteMode({ routePath, mode });
    },
    [requestedMode, routePath]
  );

  useEffect(() => {
    const discoverCurrentMode = () => {
      const next = readCurrentRouteMode(routePath);
      if (!next) return;
      setDiscoveredRouteMode((previous) =>
        previous?.routePath === next.routePath && previous.mode === next.mode
          ? previous
          : next
      );
    };
    const restoreHistoryMode = () => {
      setFrameworkNavigationIntent(null);
      discoverCurrentMode();
    };
    discoverCurrentMode();
    window.addEventListener('popstate', restoreHistoryMode);
    return () => window.removeEventListener('popstate', restoreHistoryMode);
  }, [requestedMode, routePath]);

  const pushIdentity = useCallback(
    (
      href: string,
      options?: {
        restoreFocus?: 'mobile-navigation-trigger' | 'workspace-panel';
      }
    ) => {
      setFrameworkNavigationIntent(null);
      href = modeHref(href);
      if (options?.restoreFocus === 'workspace-panel') {
        const currentDestination = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (href !== currentDestination) {
          try {
            window.sessionStorage.setItem(
              WORKSPACE_PANEL_FOCUS_INTENT,
              JSON.stringify({ destination: href, requestedAt: Date.now() })
            );
          } catch {
            // Navigation still works when storage is unavailable.
          }
        }
      }
      routerRef.current.push(href);
    },
    [modeHref]
  );

  const pushMode = useCallback(
    (mode: WorkspaceMode) => {
      setFrameworkNavigationIntent(null);
      const href = modeHref(canonicalModeHref(mode), true);
      synchronizeRouteMode(
        readWorkspaceModeQuery(
          new URL(href, window.location.origin).searchParams
        )
      );
      if (
        requestedMode === undefined &&
        new URL(href, window.location.origin).pathname ===
          window.location.pathname
      ) {
        // Mode views are already loaded. A server navigation can outlive the
        // visitor's next navigation and restore an older destination.
        window.history.pushState(null, '', href);
        return;
      }
      routerRef.current.push(href);
    },
    [canonicalModeHref, synchronizeRouteMode, modeHref, requestedMode]
  );

  const replaceMode = useCallback(
    (mode: WorkspaceMode) => {
      setFrameworkNavigationIntent(null);
      const href = modeHref(canonicalModeHref(mode), true);
      synchronizeRouteMode(
        readWorkspaceModeQuery(
          new URL(href, window.location.origin).searchParams
        )
      );
      if (
        new URL(href, window.location.origin).pathname ===
        window.location.pathname
      ) {
        // This corrects the current view's query without navigating through a
        // cached static route that can retain the original invalid query.
        window.history.replaceState(null, '', href);
        return;
      }
      routerRef.current.replace(href);
    },
    [canonicalModeHref, synchronizeRouteMode, modeHref]
  );

  const renderContextPane = useCallback<WorkspaceContextPaneRenderer>(
    ({ mobile, onNavigate, onAction }) => {
      if (!docsContext) return null;
      return (
        <DocsContextContent
          {...docsContext}
          showFrameworkSelector={false}
          frameworkSelector={
            toolbarLayout ? (
              <FrameworkSelector
                scope={docsContext.scope}
                documentId={docsContext.documentId}
                targets={docsContext.frameworkTargets}
                navigationPending={frameworkNavigationPending}
                navigateTo={navigateFramework}
                onNavigate={onNavigate}
              />
            ) : undefined
          }
          mobile={Boolean(onAction)}
          // The phone drawer (below 48rem) gets the menu built for phones; the
          // tablet drawer and desktop keep the sidebar.
          phoneMenu={mobile && toolbarLayout}
          onNavigate={onNavigate}
          onSearchHandoff={onAction ? () => onAction('search-docs') : undefined}
        />
      );
    },
    [docsContext, toolbarLayout, frameworkNavigationPending, navigateFramework]
  );

  // Passed to the shell only outside the toolbar layout (see below), so the
  // phone menu, which carries its own framework control, never renders it.
  const renderContextHeader = useCallback<WorkspaceContextPaneRenderer>(
    ({ onNavigate }) =>
      docsContext && !docsContext.apiContext ? (
        <FrameworkSelector
          scope={docsContext.scope}
          documentId={docsContext.documentId}
          targets={docsContext.frameworkTargets}
          navigationPending={frameworkNavigationPending}
          navigateTo={navigateFramework}
          onNavigate={onNavigate}
        />
      ) : null,
    [docsContext, frameworkNavigationPending, navigateFramework]
  );

  const handleContextAction = useCallback((action: string) => {
    if (action !== 'search-docs') return;
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', metaKey: true })
    );
  }, []);

  const handleMobileModalPresenceChange = useCallback((present: boolean) => {
    const isolate = (element: HTMLElement | null) => {
      if (!element) return;
      element.inert = present;
      if (present) element.setAttribute('aria-hidden', 'true');
      else element.removeAttribute('aria-hidden');
    };
    isolate(document.querySelector<HTMLElement>('[data-site-navigation]'));
    const announcementRegion = document.querySelector<HTMLElement>(
      '[data-announcement-region]'
    );
    isolate(announcementRegion);
    announcementRegion?.toggleAttribute('data-workspace-modal-hidden', present);
  }, []);

  useEffect(
    () => () => handleMobileModalPresenceChange(false),
    [handleMobileModalPresenceChange]
  );

  /*
   * Re-apply the URL fragment once the shell owns the scrolling.
   *
   * A hard load of `/docs/…#heading` — every shared link, search result and
   * docs-search deep link takes that shape — starts with the article rendered
   * straight into the document, so the browser performs its native scroll to
   * the fragment against the page scroller. Mounting this surface then makes
   * `html:has([data-website-workspace-host])` match, which is
   * `overflow: hidden` (styles/docs.css); the page scroller disappears, that
   * scroll is discarded, and the real scroller — `.docs-workspace-article`,
   * mounted with it — starts at zero. Nothing puts the reader back, so the
   * heading they followed is left off screen with no error anywhere.
   *
   * On client navigation the provider can still show the previous mode
   * until it applies the new route. Wait for that commit so a search hit
   * from the API panel can scroll the newly mounted article.
   */
  useEffect(() => {
    if (discoveringMode) return;
    const fragment = window.location.hash.slice(1);
    if (!fragment) return;
    let id: string;
    try {
      id = decodeURIComponent(fragment);
    } catch {
      // A malformed escape is not an element id either way.
      return;
    }
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, [discoveringMode, framework, routePath, routeMode]);

  const navigationSlot = useSyncExternalStore(
    subscribeNavigationSlot,
    readNavigationSlot,
    serverNavigationSlot
  );

  // Keep API available without mounting the entire generated index for a
  // single commit when the previous route was in API mode. A null slot
  // would disable the mode or select the built-in API panel instead.
  const skipPendingIndex =
    discoveringMode && defaultMode === 'Docs' && routeMode === null && apiSlot != null;

  return (
    <ThemeProvider theme="light">
      {docsContext ? (
        <DocsSearch
          key={routePath}
          framework={
            docsContext.scope === 'angular' || docsContext.scope === 'react'
              ? docsContext.scope
              : undefined
          }
          library={docsContext.activeLibrary ?? undefined}
        />
      ) : null}
      <div
        className="website-workspace-host"
        data-website-workspace-host=""
        data-docs-reading={readingLayout || undefined}
        data-workspace-framework={framework}
        data-workspace-route={routePath}
      >
        <WorkspaceProvider
          key={framework}
          resolution={resolution}
          presentation={presentation}
          contentBundle={contentBundle}
          deferRuntime={toolbarLayout}
          routePath={routePath}
          requestedMode={routeMode}
          docsSlot={docsSlot}
          runFallbackSlot={runFallbackSlot}
          apiSlot={skipPendingIndex ? false : apiSlot}
          defaultMode={defaultMode}
          pushIdentity={pushIdentity}
          pushMode={pushMode}
          replaceMode={replaceMode}
          resolveIdentityHref={getWorkspaceDestinationPath}
          getSessionId={getWebsiteWorkspaceSessionId}
          runtimeTelemetry={RUNTIME_FRAME_TELEMETRY}
          trackNavigation={trackNavigation}
          trackModeChange={trackModeChange}
          trackRuntimeAction={trackRuntimeAction}
          trackRuntimeTransition={trackRuntimeTransition}
        >
          <WorkspaceShell
            navigationLayout={toolbarLayout ? 'toolbar' : 'rail'}
            resizableNavigation={Boolean(docsContext)}
            rootElement="section"
            navigationTree={navigationTree}
            entry={
              resolution.kind === 'mapped'
                ? navigationTree
                    .flatMap((product) =>
                      product.sections.flatMap((section) => section.entries)
                    )
                    .find((entry) => entry.id === resolution.identity.id)
                : undefined
            }
            contextTrail={
              isFrameworkDocsRoute(routePath)
                ? contextTrail?.slice(2, -1)
                : contextTrail
            }
            headerActions={
              routePath === galleries.a2ui.path && (!routeMode || routeMode === 'docs')
                ? <GalleryCatalogSwitch />
                : undefined
            }
            pageActions={pageActions}
            ariaLabel="Documentation workspace"
            modeNavigationLabel="Documentation modes"
            contextPaneLabel="Documentation context"
            mobileDialogLabel="Documentation control plane"
            mobileTitle="Browse"
            tabletContextTitle="Documentation context"
            renderContextPane={docsContext ? renderContextPane : undefined}
            renderContextHeader={
              docsContext && !toolbarLayout ? renderContextHeader : undefined
            }
            onContextAction={handleContextAction}
            onMobileModalPresenceChange={handleMobileModalPresenceChange}
            mobileNavigationTriggerContainer={
              toolbarLayout ? navigationSlot : null
            }
          />
        </WorkspaceProvider>
      </div>
    </ThemeProvider>
  );
}
