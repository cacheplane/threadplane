'use client';

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Activity,
  BookOpen,
  Braces,
  Code2,
  Ellipsis,
  Play,
  Settings,
} from 'lucide-react';
import type { WorkspaceMode } from '@threadplane/cockpit-registry';
import type {
  WorkspaceCrumb,
  WorkspaceModeAvailabilityMap,
  WorkspaceUtility,
} from '../workspace-contracts';

/** What a page action can do to the toolbar menu that hosts it. */
export interface WorkspaceToolbarMenu {
  /**
   * Close the menu. Focus returns to the menu button unless the action has
   * already moved it somewhere else and passes `restoreFocus: false`.
   */
  readonly close: (options?: { readonly restoreFocus?: boolean }) => void;
  /**
   * `sheet` on phones, where the menu is a bottom sheet over a scrim, and
   * `popover` everywhere else. Fixed for as long as the menu stays open.
   */
  readonly presentation: WorkspaceToolbarPresentation;
}

export type WorkspaceToolbarPresentation = 'sheet' | 'popover';

const PHONE_QUERY = '(max-width: 47.999rem)';

/** Read when the menu opens: the server cannot know the viewport. */
const presentationNow = (): WorkspaceToolbarPresentation =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia(PHONE_QUERY).matches
    ? 'sheet'
    : 'popover';

const WorkspaceToolbarMenuContext = createContext<WorkspaceToolbarMenu | null>(
  null
);

/**
 * The toolbar menu a page action is rendered in, or `null` outside one.
 *
 * Page actions are plain `role="menuitem"` buttons and links supplied by the
 * host. An item that finishes its work (a link, a navigation) calls `close()`;
 * one that keeps working in place (an expanding list, a "Copied"
 * confirmation) does not.
 */
export function useWorkspaceToolbarMenu(): WorkspaceToolbarMenu | null {
  return useContext(WorkspaceToolbarMenuContext);
}

const WORKSPACE_TOOLBAR_MENU_LABEL = 'Page and workspace tools';

const menuItems = (menu: HTMLElement | null) =>
  Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

const modes = [
  { label: 'Docs', icon: BookOpen },
  { label: 'Run', icon: Play },
  { label: 'Code', icon: Code2 },
  { label: 'API', icon: Braces },
] as const;

export function WorkspaceToolbar({
  activeMode,
  availability,
  modeLabel,
  onModeChange,
  onUtilityChange,
  utilityTriggerRef,
  unseenProblems,
  contextTrail,
  navigationTriggers,
  pageActions,
  children,
}: {
  activeMode: WorkspaceMode;
  availability: WorkspaceModeAvailabilityMap;
  modeLabel: string;
  onModeChange: (mode: WorkspaceMode) => void;
  onUtilityChange: (utility: Exclude<WorkspaceUtility, null>) => void;
  utilityTriggerRef: RefObject<HTMLButtonElement | null>;
  unseenProblems: number;
  contextTrail?: readonly WorkspaceCrumb[];
  navigationTriggers: ReactNode;
  /**
   * `role="menuitem"` buttons and links for the current page. They lead the
   * menu, above a separator and the workspace's own Activity and Settings.
   */
  pageActions?: ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [presentation, setPresentation] =
    useState<WorkspaceToolbarPresentation>('popover');
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const menuControls = useMemo<WorkspaceToolbarMenu>(
    () => ({
      close: ({ restoreFocus = true } = {}) => {
        setOpen(false);
        if (restoreFocus) utilityTriggerRef.current?.focus();
      },
      presentation,
    }),
    [utilityTriggerRef, presentation]
  );
  const isSheet = open && presentation === 'sheet';
  const openMenu = () => {
    setPresentation(presentationNow());
    setOpen(true);
  };
  const hasPageActions = pageActions != null && pageActions !== false;
  useEffect(() => {
    if (!open) return;
    menuItems(menu.current)[0]?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  // A sheet locks the page behind it and gives way when the viewport grows
  // past the phone range (rotation, a resized window).
  useEffect(() => {
    if (!isSheet) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const query =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(PHONE_QUERY)
        : null;
    const onChange = (event: { matches: boolean }) => {
      // The same path as Escape, so focus returns to the menu button.
      if (!event.matches) menuControls.close();
    };
    query?.addEventListener('change', onChange);
    return () => {
      document.body.style.overflow = previous;
      query?.removeEventListener('change', onChange);
    };
  }, [isSheet, menuControls]);

  return (
    <header
      data-workspace-toolbar
      data-workspace-toolbar-sheet-open={isSheet || undefined}
    >
      <div data-workspace-browse>{navigationTriggers}</div>
      <nav aria-label={modeLabel} data-workspace-toolbar-modes>
        {modes.map(({ label, icon: Icon }) => (
          <button
            key={label}
            type="button"
            data-workspace-toolbar-mode={label}
            aria-pressed={activeMode === label}
            aria-disabled={!availability[label].available || undefined}
            aria-describedby={
              !availability[label].available
                ? `${id}-${label}-reason`
                : undefined
            }
            title={availability[label].reason}
            onClick={() => {
              if (availability[label].available) onModeChange(label);
            }}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
            {!availability[label].available ? (
              <span
                className="workspace-panel-heading"
                id={`${id}-${label}-reason`}
              >
                {availability[label].reason ??
                  `${label} is unavailable for this page.`}
              </span>
            ) : null}
          </button>
        ))}
      </nav>
      {contextTrail?.length ? (
        <nav aria-label="Documentation section" data-workspace-toolbar-context>
          <ol>
            {contextTrail.map((crumb, index) => (
              <li key={`${crumb.label}-${index}`}>
                {index > 0 ? <span aria-hidden="true">/</span> : null}
                {crumb.href ? (
                  <a href={crumb.href}>{crumb.label}</a>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      {children}
      <div
        ref={root}
        data-workspace-toolbar-tools
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setOpen(false);
        }}
      >
        <button
          ref={utilityTriggerRef}
          type="button"
          aria-label={WORKSPACE_TOOLBAR_MENU_LABEL}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? `${id}-menu` : undefined}
          onClick={() => (open ? setOpen(false) : openMenu())}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              if (!open) openMenu();
            }
          }}
        >
          <Ellipsis size={18} aria-hidden="true" />
        </button>
        {isSheet ? (
          <div
            data-workspace-toolbar-scrim
            aria-hidden="true"
            // Keep focus where it is: a blur would close the sheet unrestored.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => menuControls.close()}
          />
        ) : null}
        {open ? (
          <div
            ref={menu}
            data-presentation={presentation}
            id={`${id}-menu`}
            role="menu"
            aria-label={WORKSPACE_TOOLBAR_MENU_LABEL}
            // Safari does not focus buttons on pointer activation. Keep focus
            // in the menu until click runs so blur cannot remove the action.
            onMouseDown={(event) => event.preventDefault()}
            onKeyDown={(event) => {
              if (event.key === 'Tab' && presentation === 'sheet') {
                // A sheet is modal: Tab cycles inside it instead of leaving.
                const items = menuItems(menu.current);
                if (items.length === 0) return;
                event.preventDefault();
                const current = items.indexOf(
                  document.activeElement as HTMLElement
                );
                const step = event.shiftKey ? -1 : 1;
                const next =
                  current < 0
                    ? event.shiftKey
                      ? items.length - 1
                      : 0
                    : (current + step + items.length) % items.length;
                items[next]?.focus();
                return;
              }
              if (event.key === 'Escape' || event.key === 'Tab') {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                }
                setOpen(false);
                utilityTriggerRef.current?.focus();
                return;
              }
              if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
                return;
              event.preventDefault();
              const items = menuItems(menu.current);
              if (items.length === 0) return;
              const current = items.indexOf(
                document.activeElement as HTMLElement
              );
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                  ? items.length - 1
                  : (current +
                      (event.key === 'ArrowDown' ? 1 : current < 0 ? 0 : -1) +
                      items.length) %
                    items.length;
              items[next]?.focus();
            }}
          >
            {hasPageActions ? (
              <WorkspaceToolbarMenuContext.Provider value={menuControls}>
                <div
                  role="group"
                  aria-label="Page actions"
                  data-workspace-toolbar-page-actions
                >
                  {pageActions}
                </div>
                <div role="separator" data-workspace-toolbar-separator />
              </WorkspaceToolbarMenuContext.Provider>
            ) : null}
            <div role="group" aria-label="Workspace">
              {presentation === 'sheet' ? (
                <div data-workspace-toolbar-group-label aria-hidden="true">
                  Workspace
                </div>
              ) : null}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onUtilityChange('activity');
                }}
              >
                <Activity size={17} aria-hidden="true" />
                Activity
                {unseenProblems > 0 ? (
                  <span data-workspace-toolbar-unread>
                    {unseenProblems}
                    <span className="workspace-panel-heading">
                      {' '}
                      unread problems
                    </span>
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onUtilityChange('settings');
                }}
              >
                <Settings size={17} aria-hidden="true" />
                Settings
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </header>
  );
}
