'use client';
import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useIsomorphicLayoutEffect } from './internal/isomorphic-layout-effect.js';
import { useChatViewport } from './internal/use-chat-viewport.js';
import {
  availableDialogTarget,
  dialogPresentation,
} from './internal/dialog-presentation.js';

/** App-supplied search row whose unique ID is returned on selection, with title and optional subtitle. */
export interface HistorySearchResult {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  /** Short date or relative time formatted by the host. */
  readonly dateLabel?: string;
  /** Use an archive icon for this conversation. */
  readonly archived?: boolean;
}

/** Controls the search dialog's query, results, loading state, selection/close requests, and return-focus target. */
export interface HistorySearchPaletteProps {
  readonly open: boolean;
  readonly query: string;
  readonly results: readonly HistorySearchResult[];
  readonly onQueryChange: (query: string) => void;
  readonly onSelect: (id: string) => void;
  readonly onClose: () => void;
  readonly loading?: boolean;
  readonly label?: string;
  readonly description?: string;
  readonly placeholder?: string;
  readonly closeLabel?: string;
  readonly className?: string;
  readonly returnFocusTo?: HTMLElement | null;
}

// Treat the query as literal text and preserve the title’s original casing.
function titleParts(title: string, query: string) {
  const term = query.trim();
  if (!term) return [title];
  const literal = term.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
  return title.split(new RegExp('(' + literal + ')', 'iu'));
}

function searchStatus(query: string, count: number, loading: boolean) {
  if (loading) return 'Loading results…';
  if (!query.trim())
    return count ? 'Recent conversations' : 'Type a conversation title.';
  return count
    ? count + (count === 1 ? ' match' : ' matches')
    : 'No conversations match.';
}

/** Controlled search presentation. Callers own query/results, unique IDs and navigation. */
export function HistorySearchPalette({
  open,
  query,
  results,
  onQueryChange,
  onSelect,
  onClose,
  loading = false,
  label = 'Search conversations',
  description,
  placeholder = 'Search conversations',
  closeLabel = 'Close search',
  className,
  returnFocusTo,
}: HistorySearchPaletteProps) {
  const id = useId();
  const marker = useRef<HTMLSpanElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const reset = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  const escapeHeld = useRef(false);
  const space = useRef<{ target: EventTarget | null; blocked: boolean } | null>(
    null
  );
  const [active, setActive] = useState<{ query: string; id: string | null }>({
    query,
    id: null,
  });
  const found =
    active.query === query
      ? results.findIndex((row) => row.id === active.id)
      : -1;
  const activeIndex = loading || results.length === 0 ? -1 : Math.max(0, found);
  const activeId = activeIndex < 0 ? null : results[activeIndex].id;
  const latest = useRef({
    query,
    results,
    loading,
    activeId,
    onQueryChange,
    onSelect,
    onClose,
    returnFocusTo,
  });
  const [portal, setPortal] = useState<{
    document: Document;
    style: CSSProperties;
    invoker: HTMLElement | null;
  } | null>(null);
  useIsomorphicLayoutEffect(() => {
    latest.current = {
      query,
      results,
      loading,
      activeId,
      onQueryChange,
      onSelect,
      onClose,
      returnFocusTo,
    };
  });
  useIsomorphicLayoutEffect(() => {
    // Persist fallback identity too: later reorders must not silently select
    // another row or resurrect a result that was removed from the list.
    if (active.query !== query)
      setActive({ query, id: results[0]?.id ?? null });
    else if (!loading && active.id !== activeId)
      setActive({ query, id: activeId });
  }, [active.query, active.id, activeId, loading, query, results]);
  useIsomorphicLayoutEffect(() => {
    const anchor = marker.current;
    if (!open || !anchor) {
      setPortal(null);
      return;
    }
    const doc = anchor.ownerDocument;
    const win = doc.defaultView;
    const candidate = latest.current.returnFocusTo ?? doc.activeElement;
    setActive({
      query: latest.current.query,
      id: latest.current.results[0]?.id ?? null,
    });
    setPortal({
      document: doc,
      style: dialogPresentation(anchor),
      invoker:
        win &&
        candidate instanceof win.HTMLElement &&
        availableDialogTarget(candidate, doc)
          ? candidate
          : null,
    });
  }, [open]);
  useChatViewport(dialog, !!portal);
  useIsomorphicLayoutEffect(() => {
    const panel = dialog.current;
    if (!portal || !panel) return;
    const doc = portal.document;
    const win = doc.defaultView;
    let ownedFocus = false;
    const focus = () => {
      ownedFocus = panel.contains(doc.activeElement);
    };
    const resetKeys = () => {
      escapeHeld.current = false;
      space.current = null;
      composing.current = false;
    };
    const visibility = () => {
      if (doc.visibilityState === 'hidden') resetKeys();
    };
    const cancel = (event: Event) => {
      const claimed = event.defaultPrevented;
      event.preventDefault();
      event.stopPropagation();
      if (!claimed && !escapeHeld.current && !composing.current)
        latest.current.onClose();
    };
    resetKeys();
    panel.addEventListener('cancel', cancel);
    doc.addEventListener('focusin', focus);
    doc.addEventListener('visibilitychange', visibility);
    win?.addEventListener('blur', resetKeys);
    panel.showModal();
    input.current?.focus();
    focus();
    return () => {
      const current = doc.activeElement;
      const restore =
        panel.contains(current) || (current === doc.body && ownedFocus);
      panel.removeEventListener('cancel', cancel);
      doc.removeEventListener('focusin', focus);
      doc.removeEventListener('visibilitychange', visibility);
      win?.removeEventListener('blur', resetKeys);
      resetKeys();
      if (panel.open) panel.close();
      if (
        restore &&
        portal.invoker &&
        availableDialogTarget(portal.invoker, doc)
      )
        portal.invoker.focus();
    };
  }, [portal]);
  useIsomorphicLayoutEffect(() => {
    if (activeIndex >= 0)
      dialog.current
        ?.querySelectorAll<HTMLElement>('[role="option"]')
        [activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, query, results, portal]);

  const choose = (selectedId: string) => {
    const current = latest.current;
    if (
      current.loading ||
      !current.results.some((row) => row.id === selectedId)
    )
      return;
    latest.current = { ...current, activeId: selectedId };
    setActive({ query: current.query, id: selectedId });
    current.onSelect(selectedId);
  };
  const clear = () => {
    latest.current.onQueryChange('');
    input.current?.focus();
  };
  const keydown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const claimed = event.defaultPrevented;
    event.stopPropagation();
    const plain =
      !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const ime =
      composing.current ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229;
    const ignored = claimed || ime || event.repeat || !plain;
    const current = latest.current;
    if (event.key === 'Escape') {
      // Claim native cancel for this press even when IME/another handler owns it.
      escapeHeld.current = true;
      if (!ime) event.preventDefault();
      if (!ignored) current.onClose();
    } else if (event.key === 'Tab' && !claimed && !ime) {
      const doc = event.currentTarget.ownerDocument;
      const last = reset.current ?? close.current;
      if (
        doc.activeElement === event.currentTarget ||
        (event.shiftKey
          ? doc.activeElement === input.current
          : doc.activeElement === last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : input.current)?.focus();
      }
    } else if (event.key === ' ' && event.target !== input.current) {
      if (!event.repeat)
        space.current = { target: event.target, blocked: ignored };
      else
        space.current = {
          target: space.current?.target ?? event.target,
          blocked: true,
        };
      if (ignored || space.current?.blocked) event.preventDefault();
    } else if (event.key === 'Enter') {
      if (event.target === input.current) {
        if (ime) return;
        event.preventDefault();
        if (!ignored && current.activeId !== null) choose(current.activeId);
      } else if (ignored) event.preventDefault();
    } else if (
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      event.target === input.current &&
      plain &&
      !claimed &&
      !ime
    ) {
      event.preventDefault();
      if (current.loading || current.results.length === 0) return;
      const index = Math.max(
        0,
        current.results.findIndex((row) => row.id === current.activeId)
      );
      const next = Math.max(
        0,
        Math.min(
          current.results.length - 1,
          index + (event.key === 'ArrowDown' ? 1 : -1)
        )
      );
      const nextId = current.results[next].id;
      latest.current = { ...current, activeId: nextId };
      setActive({ query: current.query, id: nextId });
    }
  };
  return (
    <>
      <span ref={marker} hidden aria-hidden="true" />
      {portal &&
        createPortal(
          <dialog
            ref={dialog}
            aria-modal="true"
            aria-label={label}
            aria-describedby={description ? `${id}-description` : undefined}
            dir={portal.style.direction === 'rtl' ? 'rtl' : 'ltr'}
            style={portal.style}
            className={['tp-history-search-palette', className]
              .filter(Boolean)
              .join(' ')}
            onKeyDown={keydown}
            onKeyUp={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape') escapeHeld.current = false;
              if (event.key === ' ') {
                if (
                  (event.target !== input.current || space.current) &&
                  (!space.current ||
                    space.current.blocked ||
                    space.current.target !== event.target ||
                    event.defaultPrevented ||
                    event.repeat ||
                    composing.current ||
                    event.nativeEvent.isComposing ||
                    event.nativeEvent.keyCode === 229 ||
                    event.altKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey)
                )
                  event.preventDefault();
                space.current = null;
              }
            }}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            onClick={(event) => {
              event.stopPropagation();
              if (
                event.defaultPrevented ||
                event.target !== event.currentTarget
              )
                return;
              const rect = event.currentTarget.getBoundingClientRect();
              if (
                event.clientX < rect.left ||
                event.clientX > rect.right ||
                event.clientY < rect.top ||
                event.clientY > rect.bottom
              )
                latest.current.onClose();
            }}
          >
            <div className="tp-history-search-palette__panel">
              <div className="tp-history-search-palette__input-row">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="10.5" cy="10.5" r="7.1" />
                  <path d="m16 16 5 5" />
                </svg>
                <input
                  ref={input}
                  role="combobox"
                  aria-label={label}
                  aria-expanded="true"
                  aria-autocomplete="list"
                  aria-controls={`${id}-results`}
                  aria-activedescendant={
                    activeIndex < 0 ? undefined : `${id}-result-${activeIndex}`
                  }
                  autoComplete="off"
                  placeholder={placeholder}
                  value={query}
                  onChange={(event) =>
                    latest.current.onQueryChange(event.currentTarget.value)
                  }
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={clear}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" />
                      <path d="m9 9 6 6m-6 0 6-6" />
                    </svg>
                  </button>
                )}
                <button
                  aria-label={closeLabel}
                  ref={close}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!event.defaultPrevented) latest.current.onClose();
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
              {description && (
                <p
                  id={`${id}-description`}
                  className="tp-history-search-palette__description"
                >
                  {description}
                </p>
              )}
              <div role="status" className="tp-history-search-palette__status">
                {searchStatus(query, results.length, loading)}
              </div>
              {loading && !results.length && (
                <div
                  className="tp-history-search-palette__skeleton"
                  aria-hidden="true"
                >
                  <span />
                  <span />
                  <span />
                </div>
              )}
              {!loading && !results.length && query.trim() && (
                <div className="tp-history-search-palette__reset">
                  Try another title or a shorter phrase.
                  <button type="button" ref={reset} onClick={clear}>
                    Clear query
                  </button>
                </div>
              )}
              <ul
                id={`${id}-results`}
                role="listbox"
                aria-label={`${label} results`}
                aria-busy={loading || undefined}
              >
                {results.map((row, index) => (
                  <li
                    key={row.id}
                    role="option"
                    tabIndex={-1}
                    id={`${id}-result-${index}`}
                    aria-selected={index === activeIndex}
                    aria-disabled={loading || undefined}
                    onPointerMove={(event) => {
                      if (
                        !loading &&
                        event.pointerType === 'mouse' &&
                        (event.movementX || event.movementY) &&
                        row.id !== activeId
                      ) {
                        setActive({ query, id: row.id });
                      }
                    }}
                    onMouseDown={(event) => {
                      if (event.button === 0) event.preventDefault();
                    }}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (!event.defaultPrevented) choose(row.id);
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d={
                          row.archived
                            ? 'M3 4h18v4H3zM5 8v12h14V8M10 12h4'
                            : 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2Z'
                        }
                      />
                    </svg>
                    <span className="tp-history-search-palette__text">
                      <span className="tp-history-search-palette__title">
                        {titleParts(row.title, query).map((part, i) =>
                          i % 2 ? <mark key={i}>{part}</mark> : part
                        )}
                      </span>
                      {row.subtitle && (
                        <span className="tp-history-search-palette__subtitle">
                          {row.subtitle}
                        </span>
                      )}
                    </span>
                    {row.dateLabel && (
                      <span className="tp-history-search-palette__date">
                        {row.dateLabel}
                      </span>
                    )}
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M20 5v10H4m5-5-5 5 5 5" />
                    </svg>
                  </li>
                ))}
              </ul>
              <div
                className="tp-history-search-palette__footer"
                aria-hidden="true"
              >
                <kbd>↑</kbd>
                <kbd>↓</kbd>
                <span>Move</span>
                <kbd>↵</kbd>
                <span>Open</span>
                <kbd>Esc</kbd>Close
              </div>
            </div>
          </dialog>,
          portal.document.body
        )}
    </>
  );
}
