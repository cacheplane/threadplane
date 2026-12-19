'use client';

import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  cockpitManifest,
  type CockpitManifestEntry,
  type WorkspaceMode,
} from '@threadplane/cockpit-registry';
import type { WorkspaceCrumb } from './workspace-contracts';
import type { NavigationProduct } from '@threadplane/cockpit-shell';
import { Menu } from 'lucide-react';
import { ApiMode } from './components/api-mode/api-mode';
import { CodeMode } from './components/code-mode/code-mode';
import {
  CockpitControlPlane,
  type CockpitControlPlaneProps,
  type WorkspaceContextPaneRenderer,
} from './components/control-plane/cockpit-control-plane';
import { MobileNavOverlay } from './components/mobile-nav-overlay';
import { WorkspaceToolbar } from './components/workspace-toolbar';
import { RunMode } from './components/run-mode/run-mode';
import { PRODUCT_LABELS } from './navigation-labels';
import { useWorkspace } from './workspace-provider';
import { acquireWorkspaceViewport } from './viewport/workspace-viewport';
import {
  NavigationResizeHandle,
  useNavigationWidth,
} from './navigation-resize';

const isTabletViewport = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(min-width: 48rem) and (max-width: 63.999rem)').matches;

// The toolbar has separate phone and tablet drawers. Avoid building an
// invisible second tree of navigation controls and API exports below 64rem.
const compactToolbar = '(max-width: 63.999rem)';
const isCompactToolbar = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia(compactToolbar).matches;
const subscribeToolbar = (notify: () => void) => {
  const query = window.matchMedia?.(compactToolbar);
  query?.addEventListener('change', notify);
  return () => query?.removeEventListener('change', notify);
};
const serverCompactToolbar = () => false;

const toLabel = (value: string) =>
  value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

interface WorkspacePanelBoundaryProps {
  readonly mode: 'Docs' | 'Run' | 'Code' | 'API';
  readonly resetKey: string;
  readonly children: ReactNode;
}

interface WorkspacePanelBoundaryState {
  readonly hasError: boolean;
}

class WorkspacePanelBoundary extends Component<
  WorkspacePanelBoundaryProps,
  WorkspacePanelBoundaryState
> {
  override state: WorkspacePanelBoundaryState = { hasError: false };

  static getDerivedStateFromError(): WorkspacePanelBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(): void {
    // Panel failures stay local; applications can add telemetry at the host.
  }

  override componentDidUpdate(previous: WorkspacePanelBoundaryProps): void {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  override render() {
    if (this.state.hasError) {
      return (
        <section
          role="alert"
          aria-label={`${this.props.mode} panel unavailable`}
        >
          <p>{this.props.mode} panel unavailable.</p>
        </section>
      );
    }
    return this.props.children;
  }
}

export interface WorkspaceShellProps {
  /** Opt-in reading layout; the default retains the cockpit's mode rail. */
  readonly navigationLayout?: 'rail' | 'toolbar';
  /** Allow hosts to resize desktop navigation in either navigation layout. */
  readonly resizableNavigation?: boolean;
  readonly rootElement?: 'main' | 'section';
  readonly navigationTree?: NavigationProduct[];
  readonly manifest?: CockpitManifestEntry[];
  readonly entry?: CockpitManifestEntry;
  readonly themeControl?: ReactNode;
  readonly headerActions?: ReactNode;
  /**
   * An accurate location trail supplied by the host.
   *
   * Absent, the header keeps the label derived from the manifest identity —
   * which is what cockpit wants and what a docs route does not: the manifest's
   * `toLabel()` casing and `page: 'overview'` made a docs page read
   * "Ag Ui / Getting Started / Overview".
   */
  readonly contextTrail?: readonly WorkspaceCrumb[];
  /**
   * Actions for the current page, shown first in the toolbar layout's menu.
   *
   * Supply `role="menuitem"` buttons and links; they reach the menu through
   * `useWorkspaceToolbarMenu()`. The rail layout has no such menu and ignores
   * this slot.
   */
  readonly pageActions?: ReactNode;
  readonly ariaLabel?: string;
  readonly modeNavigationLabel?: string;
  readonly contextPaneLabel?: string;
  readonly mobileDialogLabel?: string;
  readonly mobileTitle?: string;
  /** Title of the tablet context surface; defaults to `${mobileTitle} context`. */
  readonly tabletContextTitle?: string;
  readonly renderContextPane?: WorkspaceContextPaneRenderer;
  readonly renderContextHeader?: WorkspaceContextPaneRenderer;
  readonly onContextAction?: (action: string) => void;
  readonly onMobileModalPresenceChange?: (present: boolean) => void;
  /**
   * Where the toolbar layout renders its phone navigation trigger. A host with
   * a persistent header (the website) supplies a slot there so the control
   * lives in the header instead of the sub-bar. Absent or null, the trigger
   * stays in the toolbar. The tablet trigger is unaffected.
   */
  readonly mobileNavigationTriggerContainer?: Element | null;
}

export function WorkspaceShell({
  navigationLayout = 'rail',
  resizableNavigation = false,
  rootElement = 'main',
  navigationTree = [],
  manifest = cockpitManifest,
  entry: suppliedEntry,
  themeControl,
  headerActions,
  contextTrail,
  pageActions,
  ariaLabel = 'Workspace shell',
  modeNavigationLabel = 'Workspace modes',
  contextPaneLabel = 'Workspace context',
  mobileDialogLabel = 'Workspace control plane',
  mobileTitle = 'Workspace',
  tabletContextTitle,
  renderContextPane,
  renderContextHeader,
  onContextAction,
  onMobileModalPresenceChange,
  mobileNavigationTriggerContainer,
}: WorkspaceShellProps) {
  const toolbarLayout = navigationLayout === 'toolbar';
  const compact = useSyncExternalStore(
    subscribeToolbar,
    isCompactToolbar,
    serverCompactToolbar
  );
  const showDesktopNavigation = !toolbarLayout || !compact;
  const defaultNavigationWidth = toolbarLayout ? 264 : undefined;
  const RootElement = rootElement;
  const rootRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const document = rootRef.current?.ownerDocument;
    if (document) return acquireWorkspaceViewport(document);
    return undefined;
  }, []);
  const { width: navigationWidth, update: updateNavigationWidth } =
    useNavigationWidth(resizableNavigation, defaultNavigationWidth);
  const workspace = useWorkspace();
  const {
    resolution,
    presentation,
    contentBundle,
    docsSlot,
    runFallbackSlot,
    apiSlot,
    activeMode,
    modeAvailability,
    activeUtility,
    activityOpenCycle,
    unseenProblems,
    events,
    expanded,
    hydrated,
    hostServices,
    runtimeController,
    mobileNavigationTriggerRef,
    getSessionId,
    runtimeTelemetry,
    trackNavigation,
    selectMode,
    setActiveUtility,
    setExpanded,
    clearActivity,
    recheckRuntime,
    reloadRuntime,
    openRuntime,
    copyDiagnostics,
  } = workspace;
  const [isNavigationOpen, setIsNavigationOpen] = useState(false);
  const [isMobileOverlayPresent, setIsMobileOverlayPresent] = useState(false);
  const [isTabletContextOpen, setIsTabletContextOpen] = useState(false);
  const [isTabletContextPresent, setIsTabletContextPresent] = useState(false);
  const tabletContextTriggerRef = useRef<HTMLButtonElement>(null);
  const toolbarUtilityTriggerRef = useRef<HTMLButtonElement>(null);
  const [utilityOpenedOverlay, setUtilityOpenedOverlay] = useState(false);
  const pendingToolbarFocusRef = useRef(false);
  const pendingTabletFocusModeRef = useRef<WorkspaceMode | null>(null);
  const mappedEntry =
    suppliedEntry ??
    (resolution.kind === 'mapped'
      ? manifest.find((candidate) => candidate.id === resolution.identity.id)
      : undefined);
  const identityKey =
    resolution.kind === 'mapped' ? resolution.identity.id : resolution.docsPath;
  const capability =
    resolution.kind === 'mapped'
      ? resolution.identity.topic
      : resolution.docsPath;
  const entryTitle =
    resolution.kind === 'mapped' ? resolution.identity.title : resolution.title;
  const contextLabel =
    resolution.kind === 'mapped'
      ? [
          PRODUCT_LABELS[resolution.identity.product] ??
            toLabel(resolution.identity.product),
          toLabel(resolution.identity.section),
          toLabel(resolution.identity.topic),
        ].join(' / ')
      : resolution.title;
  const isMobileModalActive = isNavigationOpen || isMobileOverlayPresent;
  const presentationCapability =
    presentation.kind === 'capability' ? presentation : null;

  const handleActiveUtilityChange = useCallback(
    (utility: CockpitControlPlaneProps['activeUtility']) => {
      setActiveUtility(utility);
      if (utility !== null && isTabletViewport()) {
        setIsTabletContextOpen(true);
      }
    },
    [setActiveUtility]
  );

  const controlPlaneProps = useMemo<
    Omit<CockpitControlPlaneProps, 'mobile' | 'onModeSelected' | 'onNavigate'>
  >(
    () => ({
      navigationTree,
      manifest,
      entry: mappedEntry,
      resolutionTitle: entryTitle,
      modeAvailability,
      modeNavigationLabel,
      contextPaneLabel,
      hostServices,
      activeMode,
      onModeChange: selectMode,
      activeUtility,
      onActiveUtilityChange: handleActiveUtilityChange,
      activityOpenCycle,
      unseenProblems,
      runtimeSnapshot: runtimeController.snapshot,
      events,
      expanded,
      onExpandedChange: setExpanded,
      onClearActivity: clearActivity,
      onRecheck: recheckRuntime,
      onReload: reloadRuntime,
      onOpenRuntime: openRuntime,
      onCopyDiagnostics: copyDiagnostics,
      trackNavigation,
      themeControl,
      renderContextPane,
      renderContextHeader,
      persistentContextPane: toolbarLayout,
    }),
    [
      activeMode,
      activeUtility,
      activityOpenCycle,
      unseenProblems,
      clearActivity,
      copyDiagnostics,
      entryTitle,
      events,
      expanded,
      handleActiveUtilityChange,
      hostServices,
      manifest,
      mappedEntry,
      modeAvailability,
      modeNavigationLabel,
      navigationTree,
      openRuntime,
      recheckRuntime,
      reloadRuntime,
      runtimeController.snapshot,
      selectMode,
      setExpanded,
      themeControl,
      renderContextPane,
      renderContextHeader,
      trackNavigation,
      contextPaneLabel,
      toolbarLayout,
    ]
  );

  const hasPersistentRunPanel =
    modeAvailability.Run.available && Boolean(contentBundle.runtimeUrl);
  const focusWorkspacePanel = useCallback((mode: WorkspaceMode) => {
    const target = document.querySelector<HTMLElement>(
      `[data-workspace-panel-target="${mode}"]`
    );
    if (!target || target.closest('[inert]')) return;
    target.focus();
  }, []);
  const focusTabletUtilityInvoker = useCallback(
    (utility: Exclude<CockpitControlPlaneProps['activeUtility'], null>) => {
      document
        .querySelector<HTMLElement>(
          `[data-workspace-desktop-navigation] [data-workspace-utility="${utility}"] button`
        )
        ?.focus();
    },
    []
  );
  const handlePrimaryModeSelected = useCallback(
    (mode: WorkspaceMode) => {
      if (!isTabletViewport()) {
        if (typeof window.requestAnimationFrame === 'function') {
          window.requestAnimationFrame(() => focusWorkspacePanel(mode));
        } else {
          window.setTimeout(() => focusWorkspacePanel(mode), 0);
        }
        return;
      }
      setIsTabletContextOpen(false);
      if (isTabletContextPresent) {
        pendingTabletFocusModeRef.current = mode;
      } else if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => focusWorkspacePanel(mode));
      } else {
        window.setTimeout(() => focusWorkspacePanel(mode), 0);
      }
    },
    [focusWorkspacePanel, isTabletContextOpen, isTabletContextPresent]
  );
  useEffect(() => {
    if (isTabletContextPresent) return undefined;
    if (pendingToolbarFocusRef.current) {
      pendingToolbarFocusRef.current = false;
      toolbarUtilityTriggerRef.current?.focus();
    }
    const mode = pendingTabletFocusModeRef.current;
    if (!mode) return undefined;
    pendingTabletFocusModeRef.current = null;
    const focus = () => focusWorkspacePanel(mode);
    if (typeof window.requestAnimationFrame === 'function') {
      const frame = window.requestAnimationFrame(focus);
      return () => window.cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(focus, 0);
    return () => window.clearTimeout(timer);
  }, [focusWorkspacePanel, isTabletContextPresent]);
  const isAdaptiveSurfaceActive =
    isMobileModalActive || isTabletContextOpen || isTabletContextPresent;
  useEffect(() => {
    onMobileModalPresenceChange?.(isMobileModalActive);
    return () => {
      if (isMobileModalActive) onMobileModalPresenceChange?.(false);
    };
  }, [isMobileModalActive, onMobileModalPresenceChange]);
  const panelHeading = (mode: WorkspaceMode) => (
    <h2
      className="workspace-panel-heading"
      data-workspace-panel-target={mode}
      tabIndex={-1}
    >
      {entryTitle} {mode}
    </h2>
  );

  const mobileNavigationTrigger = (
    <button
      ref={mobileNavigationTriggerRef}
      type="button"
      className="workspace-mobile-navigation-trigger"
      aria-expanded={isNavigationOpen}
      onClick={() => {
        setActiveUtility(null);
        setUtilityOpenedOverlay(false);
        setIsNavigationOpen(true);
      }}
    >
      <Menu size={18} aria-hidden="true" />
      <span data-workspace-navigation-label="">Browse docs</span>
    </button>
  );

  return (
    <RootElement
      ref={rootRef}
      aria-label={ariaLabel}
      className="workspace-shell h-screen overflow-hidden"
      data-workspace-shell=""
      data-workspace-navigation-layout={navigationLayout}
      data-workspace-kind={resolution.kind}
      data-workspace-mode={activeMode}
      data-hydrated={hydrated ? 'true' : 'false'}
      style={
        resizableNavigation
          ? ({
              '--workspace-navigation-width': `${navigationWidth}px`,
            } as CSSProperties)
          : undefined
      }
    >
      <div
        className="workspace-shell-navigation min-h-0 overflow-hidden"
        data-workspace-desktop-navigation
        inert={isMobileModalActive ? true : undefined}
        aria-hidden={isMobileModalActive ? true : undefined}
      >
        {showDesktopNavigation && (
          <CockpitControlPlane
            {...controlPlaneProps}
            layout={toolbarLayout ? 'pane' : 'full'}
            onUtilityDismissed={
              toolbarLayout
                ? () => toolbarUtilityTriggerRef.current?.focus()
                : undefined
            }
            onModeSelected={handlePrimaryModeSelected}
          />
        )}
        {resizableNavigation && showDesktopNavigation && (
          <NavigationResizeHandle
            width={navigationWidth}
            defaultWidth={defaultNavigationWidth}
            onChange={updateNavigationWidth}
          />
        )}
      </div>

      <MobileNavOverlay
        controlPlaneProps={controlPlaneProps}
        dialogLabel={mobileDialogLabel}
        title={mobileTitle}
        isOpen={isNavigationOpen}
        onClose={() => setIsNavigationOpen(false)}
        onPresenceChange={setIsMobileOverlayPresent}
        triggerRef={
          toolbarLayout && utilityOpenedOverlay
            ? toolbarUtilityTriggerRef
            : mobileNavigationTriggerRef
        }
        controlPlaneLayout={toolbarLayout ? 'pane' : 'full'}
        onUtilityDismissed={
          toolbarLayout
            ? () => {
                // The article toolbar remains inert until this modal closes. Keep
                // focus in the restored navigation when closing a utility panel.
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLElement>(
                      '.workspace-mobile-control-plane[data-variant="mobile"] [data-control-plane-pane] button'
                    )
                    ?.focus()
                );
              }
            : undefined
        }
        onFocusDestination={focusWorkspacePanel}
        onContextAction={onContextAction}
      />

      <MobileNavOverlay
        controlPlaneProps={controlPlaneProps}
        dialogLabel={`${mobileDialogLabel} context`}
        title={tabletContextTitle ?? `${mobileTitle} context`}
        variant="tablet"
        controlPlaneLayout="pane"
        isOpen={isTabletContextOpen}
        onClose={() => setIsTabletContextOpen(false)}
        onPresenceChange={setIsTabletContextPresent}
        triggerRef={
          toolbarLayout && utilityOpenedOverlay
            ? toolbarUtilityTriggerRef
            : tabletContextTriggerRef
        }
        onFocusDestination={focusWorkspacePanel}
        onUtilityDismissed={
          toolbarLayout
            ? () => {
                pendingToolbarFocusRef.current = true;
                setIsTabletContextOpen(false);
              }
            : focusTabletUtilityInvoker
        }
        onContextAction={onContextAction}
      />

      <section
        className="grid grid-rows-[auto_1fr] grid-cols-[minmax(0,1fr)] overflow-hidden bg-[var(--ds-surface)]"
        data-workspace-surface
        inert={isAdaptiveSurfaceActive ? true : undefined}
        aria-hidden={isAdaptiveSurfaceActive ? true : undefined}
      >
        {toolbarLayout ? (
          <WorkspaceToolbar
            activeMode={activeMode}
            availability={modeAvailability}
            modeLabel={modeNavigationLabel}
            utilityTriggerRef={toolbarUtilityTriggerRef}
            unseenProblems={unseenProblems}
            contextTrail={contextTrail}
            pageActions={pageActions}
            onModeChange={(mode) => {
              setActiveUtility(null);
              selectMode(mode);
              handlePrimaryModeSelected(mode);
            }}
            onUtilityChange={(utility) => {
              setUtilityOpenedOverlay(true);
              setActiveUtility(utility);
              if (isTabletViewport()) setIsTabletContextOpen(true);
              else if (
                typeof window.matchMedia === 'function' &&
                window.matchMedia('(max-width: 47.999rem)').matches
              )
                setIsNavigationOpen(true);
            }}
            navigationTriggers={
              <>
                {mobileNavigationTriggerContainer
                  ? createPortal(
                      mobileNavigationTrigger,
                      mobileNavigationTriggerContainer
                    )
                  : mobileNavigationTrigger}
                <button
                  ref={tabletContextTriggerRef}
                  type="button"
                  className="workspace-tablet-context-trigger"
                  aria-expanded={isTabletContextOpen}
                  onClick={() => {
                    setActiveUtility(null);
                    setUtilityOpenedOverlay(false);
                    setIsTabletContextOpen(true);
                  }}
                >
                  <Menu size={18} aria-hidden="true" />
                  <span>Browse docs</span>
                </button>
              </>
            }
          >
            {headerActions}
          </WorkspaceToolbar>
        ) : (
          <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--ds-border)]">
            <div className="flex items-center gap-3 min-w-0">
              <button
                ref={mobileNavigationTriggerRef}
                className="workspace-mobile-navigation-trigger"
                onClick={() => setIsNavigationOpen(true)}
                aria-label="Open navigation"
                aria-expanded={isNavigationOpen}
                tabIndex={isMobileModalActive ? -1 : undefined}
              >
                <Menu size={20} strokeWidth={2} aria-hidden="true" />
              </button>
              <button
                ref={tabletContextTriggerRef}
                className="workspace-tablet-context-trigger"
                onClick={() => setIsTabletContextOpen(true)}
                aria-label="Open context"
                aria-expanded={isTabletContextOpen}
                tabIndex={isTabletContextPresent ? -1 : undefined}
              >
                <Menu size={20} strokeWidth={2} aria-hidden="true" />
              </button>
              {contextTrail && contextTrail.length > 0 ? (
                <nav aria-label="Breadcrumb" data-workspace-trail>
                  <ol data-workspace-trail-list>
                    {contextTrail.map((crumb, index) => {
                      const isLast = index === contextTrail.length - 1;
                      const icon = crumb.icon ? (
                        <span data-workspace-trail-icon aria-hidden="true">
                          {crumb.icon}
                        </span>
                      ) : null;
                      return (
                        <li key={`${crumb.label}-${index}`}>
                          {crumb.href && !isLast ? (
                            <a href={crumb.href} data-workspace-trail-link>
                              {icon}
                              {crumb.label}
                            </a>
                          ) : (
                            <span
                              data-workspace-trail-current={isLast || undefined}
                              aria-current={isLast ? 'page' : undefined}
                            >
                              {icon}
                              {crumb.label}
                            </span>
                          )}
                          {isLast ? null : (
                            <span
                              data-workspace-trail-separator
                              aria-hidden="true"
                            >
                              /
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </nav>
              ) : (
                <p className="text-[var(--ds-text-muted)] font-mono text-xs truncate">
                  {contextLabel}
                </p>
              )}
            </div>
            {headerActions ? (
              <div className="shrink-0" data-workspace-header-actions>
                {headerActions}
              </div>
            ) : null}
          </header>
        )}

        <div className="min-h-0 relative" data-workspace-panels>
          {hasPersistentRunPanel ? (
            <div
              className={
                'h-full ' +
                (activeMode === 'Run' ? '' : 'invisible absolute inset-0')
              }
              aria-hidden={activeMode === 'Run' ? undefined : true}
              data-workspace-panel="Run"
              role="region"
              aria-label="Run workspace panel"
            >
              {panelHeading('Run')}
              <WorkspacePanelBoundary
                mode="Run"
                resetKey={`${identityKey}:${runtimeController.targetGeneration}:${runtimeController.frameGeneration}`}
              >
                <RunMode
                  entryTitle={entryTitle}
                  runtimeUrl={runtimeController.validatedRuntimeUrl}
                  capabilitySlug={capability}
                  frameRef={runtimeController.frameRef}
                  frameGeneration={runtimeController.frameGeneration}
                  targetGeneration={runtimeController.targetGeneration}
                  onFrameLoad={runtimeController.onFrameLoad}
                  runtimePhase={runtimeController.snapshot.phase}
                  getSessionId={getSessionId}
                  telemetry={runtimeTelemetry}
                />
              </WorkspacePanelBoundary>
            </div>
          ) : null}

          {activeMode === 'Run' &&
          !hasPersistentRunPanel &&
          modeAvailability.Run.available ? (
            <div
              role="region"
              aria-label="Run workspace panel"
              className="h-full"
            >
              {panelHeading('Run')}
              <WorkspacePanelBoundary mode="Run" resetKey={identityKey}>
                {runFallbackSlot}
              </WorkspacePanelBoundary>
            </div>
          ) : null}

          {activeMode === 'Code' &&
          modeAvailability.Code.available &&
          presentationCapability ? (
            <div
              role="region"
              aria-label="Code workspace panel"
              className="h-full"
            >
              {panelHeading('Code')}
              <WorkspacePanelBoundary mode="Code" resetKey={identityKey}>
                <CodeMode
                  entryTitle={entryTitle}
                  codeAssetPaths={presentationCapability.codeAssetPaths}
                  backendAssetPaths={presentationCapability.backendAssetPaths}
                  codeFiles={contentBundle.codeFiles}
                  promptFiles={contentBundle.promptFiles}
                  capability={capability}
                />
              </WorkspacePanelBoundary>
            </div>
          ) : null}

          {activeMode === 'Docs' && modeAvailability.Docs.available ? (
            <div
              role="region"
              aria-label="Docs workspace panel"
              className="h-full"
            >
              {panelHeading('Docs')}
              <WorkspacePanelBoundary mode="Docs" resetKey={identityKey}>
                {docsSlot}
              </WorkspacePanelBoundary>
            </div>
          ) : null}

          {activeMode === 'API' &&
          modeAvailability.API.available &&
          (apiSlot != null || presentationCapability) ? (
            <div
              role="region"
              aria-label="API workspace panel"
              className="h-full"
            >
              {panelHeading('API')}
              <WorkspacePanelBoundary mode="API" resetKey={identityKey}>
                {apiSlot ?? (
                  <ApiMode
                    docSections={contentBundle.docSections}
                    hasCodeFiles={
                      Object.keys(contentBundle.codeFiles).length > 0
                    }
                  />
                )}
              </WorkspacePanelBoundary>
            </div>
          ) : null}
        </div>
      </section>
    </RootElement>
  );
}
