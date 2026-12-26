'use client';
import {
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './internal/close-icon.js';
import { NewChatButton } from './internal/new-chat-button.js';
import type { AgentStatus } from '@threadplane/core';
import { useIsomorphicLayoutEffect } from './internal/isomorphic-layout-effect.js';
import { useChatViewport } from './internal/use-chat-viewport.js';

declare const process: { readonly env: { readonly NODE_ENV?: string } };

/** What the Devtools button reads from a session: its status, as `AgentSession` provides. */
export interface ChatSidenavDevtoolsSource {
  getSnapshot(): { readonly status: AgentStatus };
  subscribe(notify: () => void): () => void;
}

/** The props to spread onto `ChatDebug` so the sidenav button drives it. */
export interface ChatSidenavDevtoolsPanel {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly defaultDock: 'bottom';
  readonly launcher: 'none';
  readonly closeOnOutsideClick: false;
}

/** Adds a footer Devtools button that opens a debug panel docked to the bottom. */
export interface ChatSidenavDevtools {
  /** The session whose `running` status lights the button's streaming dot. */
  readonly session: ChatSidenavDevtoolsSource;
  /**
   * Renders the panel, typically `<ChatDebug {...panel} ... />`. It is not
   * called until the button is first pressed, so the application can load
   * `@threadplane/react/debug` lazily.
   */
  readonly render: (panel: ChatSidenavDevtoolsPanel) => ReactNode;
  readonly label?: string;
  readonly buttonLabel?: string;
}

/** Navigation presentation: expanded body, collapsed content, or a drawer controlled by open. */
export type ChatSidenavMode = 'expanded' | 'collapsed' | 'drawer';

/** Controls navigation mode and drawer visibility, persistent content slots, labels, and optional keyboard shortcuts. */
export interface ChatSidenavProps {
  readonly mode: ChatSidenavMode;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onModeChange: (mode: Exclude<ChatSidenavMode, 'drawer'>) => void;
  readonly children?: ReactNode;
  readonly collapsedContent?: ReactNode;
  readonly className?: string;
  readonly label?: string;
  readonly launcherLabel?: string;
  readonly closeLabel?: string;
  readonly expandLabel?: string;
  readonly collapseLabel?: string;
  readonly toggleShortcut?: boolean;
  /** Places New chat above search. Omit the corresponding section action when using this header action. */
  readonly onNewChat?: () => void;
  readonly newChatLabel?: string;
  readonly onSearch?: () => void;
  readonly searchLabel?: string;
  readonly searchShortcut?: boolean;
  /**
   * Opt-in footer Devtools button, as Angular's `[agent]` input adds. Omitted
   * from production builds (`process.env.NODE_ENV === 'production'`).
   */
  readonly devtools?: ChatSidenavDevtools;
}

function composedParent(element: Element): Element | null {
  return (
    element.parentElement ?? (element.getRootNode() as ShadowRoot).host ?? null
  );
}

/** Whether a key event came from a text control or editable region, through shadow roots. */
export function shortcutTargetIsEditable(event: KeyboardEvent): boolean {
  let editable: boolean | undefined;
  // The composed path retains shadow form controls that window event retargeting hides.
  for (const target of event.composedPath()) {
    if ((target as Node).nodeType !== 1) continue;
    const element = target as Element;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName)) return true;
    if (editable !== undefined) continue;
    const value = element.getAttribute('contenteditable')?.toLowerCase();
    if (value === 'false') editable = false;
    else if (value === '' || value === 'true' || value === 'plaintext-only')
      editable = true;
  }
  return editable === true;
}

/** Production builds drop the Devtools button, as Angular does outside dev mode. */
const chatDevtoolsIncluded = process.env.NODE_ENV !== 'production';

function SidenavDevtools({
  devtools,
  collapsed,
  root,
  launcher,
  closeDrawer,
}: {
  readonly root: RefObject<HTMLDivElement | null>;
  readonly launcher: RefObject<HTMLButtonElement | null>;
  readonly closeDrawer?: () => void;
  readonly devtools: ChatSidenavDevtools;
  readonly collapsed: boolean;
}) {
  const { session } = devtools;
  const running =
    useSyncExternalStore(
      session.subscribe,
      () => session.getSnapshot().status,
      () => session.getSnapshot().status
    ) === 'running';
  const [open, setOpen] = useState(false);
  // The panel mounts on first press and stays mounted so its state survives.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const label = devtools.label ?? 'Devtools';
  const buttonLabel = devtools.buttonLabel ?? 'Open chat devtools';
  const change = (next: boolean) => {
    setOpen(next);
    if (next) {
      // Keep the dock outside the drawer's hidden and inert subtree.
      setContainer(root.current);
      closeDrawer?.();
    }
  };
  const wasOpen = useRef(false);
  useIsomorphicLayoutEffect(() => {
    const closed = wasOpen.current && !open;
    wasOpen.current = open;
    // Closing from inside the panel unmounts the focused control; focus the
    // button then, but never take focus from an outside control.
    const document = button.current?.ownerDocument;
    if (closed && document?.activeElement === document?.body) {
      const target = button.current?.closest('[hidden], [inert]') ? launcher : button;
      target.current?.focus();
    }
  }, [open, launcher]);
  return (
    <div className="tp-chat-sidenav__footer">
      <button
        ref={button}
        type="button"
        className="tp-chat-sidenav__devtools"
        aria-label={buttonLabel}
        title={buttonLabel}
        aria-expanded={open}
        onClick={() => change(!open)}
      >
        <span
          className="tp-chat-sidenav__devtools-dot"
          data-streaming={running ? 'true' : 'false'}
          aria-hidden="true"
        />
        {!collapsed && (
          <span className="tp-chat-sidenav__devtools-label">{label}</span>
        )}
      </button>
      {container &&
        createPortal(
          devtools.render({
            open,
            onOpenChange: change,
            defaultDock: 'bottom',
            launcher: 'none',
            closeOnOutsideClick: false,
          }),
          container
        )}
    </div>
  );
}

/** Controlled navigation presentation; children remain mounted in every mode. */
export function ChatSidenav({
  mode,
  open,
  onOpenChange,
  onModeChange,
  children,
  collapsedContent,
  className,
  label = 'Conversations',
  launcherLabel = 'Open conversations',
  closeLabel = 'Close conversations',
  expandLabel = 'Expand conversations',
  collapseLabel = 'Collapse conversations',
  toggleShortcut,
  onNewChat,
  newChatLabel = 'New chat',
  onSearch,
  searchLabel = 'Search conversations',
  searchShortcut,
  devtools,
}: ChatSidenavProps) {
  const id = useId();
  const navId = `${id}-nav`;
  const bodyId = `${id}-body`;
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const compact = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const ownedFocus = useRef<Element | null>(null);
  const ownedRegion = useRef<'body' | 'compact' | null>(null);
  const previous = useRef<{ mode: ChatSidenavMode; open: boolean } | null>(
    null
  );
  const drawer = mode === 'drawer';
  useChatViewport(root, drawer && open);
  const closedDrawer = drawer && !open;
  const collapsed = mode === 'collapsed';
  const toggleLabel = collapsed ? expandLabel : collapseLabel;
  const shortcutEnabled = toggleShortcut === true;
  const searchShortcutEnabled = searchShortcut === true && !!onSearch;
  const listenerEnabled = shortcutEnabled || searchShortcutEnabled;
  const committed = useRef({
    mode,
    onModeChange,
    onSearch,
    shortcutEnabled,
    searchShortcutEnabled,
  });

  useIsomorphicLayoutEffect(() => {
    committed.current = {
      mode,
      onModeChange,
      onSearch,
      shortcutEnabled,
      searchShortcutEnabled,
    };
  }, [mode, onModeChange, onSearch, shortcutEnabled, searchShortcutEnabled]);

  useIsomorphicLayoutEffect(() => {
    if (!listenerEnabled) return;
    const element = root.current;
    const owner = element?.ownerDocument.defaultView;
    if (!element || !owner) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const current = committed.current;
      const toggleKey = event.key === 'b' || event.key === 'B';
      const searchKey = event.key === 'k' || event.key === 'K';
      if (
        !(toggleKey && current.shortcutEnabled && current.mode !== 'drawer') &&
        !(searchKey && current.searchShortcutEnabled && current.onSearch)
      )
        return;
      if (
        !element.isConnected ||
        !event.cancelable ||
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        shortcutTargetIsEditable(event)
      )
        return;
      for (
        let ancestor: Element | null = element;
        ancestor;
        ancestor = composedParent(ancestor)
      ) {
        if (ancestor.hasAttribute('hidden') || ancestor.hasAttribute('inert'))
          return;
      }
      // Claim before calling controlled owners so later window listeners cannot also win.
      event.preventDefault();
      if (searchKey) current.onSearch?.();
      else
        current.onModeChange(
          current.mode === 'collapsed' ? 'expanded' : 'collapsed'
        );
    };
    owner.addEventListener('keydown', handleKeyDown);
    return () => owner.removeEventListener('keydown', handleKeyDown);
  }, [listenerEnabled]);

  useIsomorphicLayoutEffect(() => {
    const prior = previous.current;
    previous.current = { mode, open };
    if (prior?.mode === mode && prior.open === open) return;
    if (drawer && open && (!prior || prior.mode !== 'drawer' || !prior.open)) {
      close.current?.focus();
      return;
    }
    if (!prior) return;
    const document = root.current?.ownerDocument;
    const active = document?.activeElement;
    // Browsers can blur a newly hidden element before layout effects run.
    // Remember local ownership, but never override an external focused control.
    const focused = active === document?.body ? ownedFocus.current : active;
    const captured = focused === ownedFocus.current;
    if (!focused || (!root.current?.contains(focused) && !captured)) return;
    // React focus capture follows logical slot ownership across body portals.
    // Physical containment remains useful for ordinary and shadow-host focus.
    const inBody =
      body.current?.contains(focused) ||
      (captured && ownedRegion.current === 'body');
    const inCompact =
      compact.current?.contains(focused) ||
      (captured && ownedRegion.current === 'compact');
    const disappeared =
      (focused === launcher.current && !closedDrawer) ||
      (focused === close.current && !(drawer && open)) ||
      (focused === toggle.current && drawer) ||
      (closedDrawer && panel.current?.contains(focused)) ||
      (inBody && (collapsed || closedDrawer)) ||
      (inCompact && !collapsed);
    if (disappeared) {
      (closedDrawer ? launcher.current : toggle.current)?.focus();
    }
  }, [mode, open, drawer, closedDrawer, collapsed]);

  return (
    <div
      ref={root}
      className={[
        'tp-chat',
        'tp-chat-sidenav',
        `tp-chat-sidenav--${mode}`,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      onFocusCapture={(event) => {
        ownedFocus.current = event.target;
        ownedRegion.current = null;
      }}
      onBlurCapture={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          ownedFocus.current = null;
          ownedRegion.current = null;
        }
      }}
    >
      <button
        ref={launcher}
        type="button"
        className="tp-chat-sidenav__launcher"
        aria-label={launcherLabel}
        aria-controls={navId}
        aria-expanded={drawer && open}
        hidden={!closedDrawer}
        onClick={() => onOpenChange(true)}
      >
        {launcherLabel}
      </button>
      <nav
        ref={panel}
        id={navId}
        aria-label={label}
        className="tp-chat-sidenav__panel"
        hidden={closedDrawer}
        inert={closedDrawer}
        onKeyDown={(event) => {
          if (
            !drawer ||
            !open ||
            event.key !== 'Escape' ||
            event.defaultPrevented ||
            event.nativeEvent.isComposing ||
            event.nativeEvent.keyCode === 229
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          onOpenChange(false);
        }}
      >
        <div className="tp-chat-sidenav__header">
          {onNewChat && (
            <NewChatButton label={newChatLabel} onNewChat={onNewChat} />
          )}
          <button
            ref={toggle}
            type="button"
            className="tp-chat-sidenav__toggle"
            aria-label={toggleLabel}
            aria-controls={bodyId}
            aria-expanded={!collapsed}
            aria-keyshortcuts={
              shortcutEnabled && !drawer ? 'Control+B Meta+B' : undefined
            }
            title={
              drawer
                ? undefined
                : shortcutEnabled
                ? `${toggleLabel} (Ctrl/Command+B)`
                : toggleLabel
            }
            hidden={drawer}
            onClick={() => onModeChange(collapsed ? 'expanded' : 'collapsed')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
            </svg>
          </button>
          <button
            ref={close}
            type="button"
            className="tp-chat-sidenav__close"
            aria-label={closeLabel}
            title={closeLabel}
            hidden={!drawer || !open}
            onClick={() => onOpenChange(false)}
          >
            <CloseIcon />
          </button>
        </div>
        {onSearch && (
          <div className="tp-chat-sidenav__search-row">
            <button
              type="button"
              className="tp-chat-sidenav__search"
              aria-label={searchLabel}
              aria-keyshortcuts={
                searchShortcutEnabled ? 'Control+K Meta+K' : undefined
              }
              title={
                searchShortcutEnabled
                  ? `${searchLabel} (Ctrl/Command+K)`
                  : searchLabel
              }
              onClick={() => onSearch()}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                aria-hidden="true"
                focusable="false"
              >
                <circle cx="8.5" cy="8.5" r="5.75" />
                <path d="m13 13 4.25 4.25" />
              </svg>
              <span className="tp-chat-sidenav__search-label">
                {searchLabel}
              </span>
            </button>
          </div>
        )}
        <div
          ref={body}
          id={bodyId}
          className="tp-chat-sidenav__body"
          hidden={collapsed}
          inert={collapsed}
          onFocusCapture={() => {
            ownedRegion.current = 'body';
          }}
        >
          {children}
        </div>
        {collapsedContent !== undefined && (
          <div
            ref={compact}
            className="tp-chat-sidenav__collapsed-content"
            hidden={!collapsed}
            inert={!collapsed}
            onFocusCapture={() => {
              ownedRegion.current = 'compact';
            }}
          >
            {collapsedContent}
          </div>
        )}
        {devtools && chatDevtoolsIncluded && (
          <SidenavDevtools
            devtools={devtools}
            collapsed={collapsed}
            root={root}
            launcher={launcher}
            closeDrawer={drawer ? () => onOpenChange(false) : undefined}
          />
        )}
      </nav>
    </div>
  );
}
