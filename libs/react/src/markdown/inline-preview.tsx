'use client';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { Citation } from '@threadplane/core';
import { markdownUrl } from '@threadplane/content/markdown';
import { previewPosition } from './preview-position.js';
import { dialogPresentation } from '../chat/internal/dialog-presentation.js';
import { CitationSourceSummary } from '../chat/internal/citation-source-summary.js';

const previewSize = 360;

function available(target: HTMLElement) {
  const win = target.ownerDocument.defaultView;
  if (
    !win ||
    !target.isConnected ||
    target.closest('[hidden], [inert]') ||
    target.matches(':disabled')
  )
    return false;
  for (
    let ancestor: HTMLElement | null = target;
    ancestor;
    ancestor = ancestor.parentElement
  ) {
    const style = win.getComputedStyle(ancestor);
    if (
      ancestor.tagName === 'DETAILS' &&
      !ancestor.hasAttribute('open') &&
      !ancestor.querySelector(':scope > summary')?.contains(target)
    )
      return false;
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse'
    )
      return false;
  }
  return true;
}

/** Local presentation only: borrowed metadata is never fetched or observed. */
export function InlinePreview({
  citation,
  label,
}: {
  readonly citation: Citation;
  readonly label: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({ left: 8, top: 8 });
  const timers = useRef<{
    open?: ReturnType<typeof setTimeout>;
    close?: ReturnType<typeof setTimeout>;
  }>({});
  const suppressed = useRef(false);
  const spaceBlocked = useRef(false);
  const cancel = () => {
    clearTimeout(timers.current.open);
    clearTimeout(timers.current.close);
    timers.current.open = undefined;
    timers.current.close = undefined;
  };
  const ownsFocus = () => {
    const active = trigger.current?.ownerDocument.activeElement;
    return (
      active === trigger.current || !!panel.current?.contains(active ?? null)
    );
  };
  const dismiss = (restore = false) => {
    cancel();
    suppressed.current = true;
    const button = trigger.current;
    const restoreFocus =
      restore &&
      !!panel.current?.contains(button?.ownerDocument.activeElement ?? null);
    setOpen(false);
    if (restoreFocus && button && available(button)) button.focus();
  };
  const activate = () => {
    cancel();
    suppressed.current = false;
    setOpen(true);
  };
  const hover = (event: React.PointerEvent<HTMLButtonElement>) => {
    clearTimeout(timers.current.close);
    timers.current.close = undefined;
    if (
      event.pointerType !== 'touch' &&
      event.currentTarget.ownerDocument.defaultView?.matchMedia?.(
        '(hover: hover) and (pointer: fine)'
      ).matches &&
      timers.current.open === undefined
    )
      timers.current.open = setTimeout(activate, 120);
  };
  const leave = () => {
    cancel();
    timers.current.close = setTimeout(() => {
      timers.current.close = undefined;
      if (!ownsFocus()) setOpen(false);
    }, 200);
  };
  useEffect(
    () => () => {
      clearTimeout(timers.current.open);
      clearTimeout(timers.current.close);
    },
    []
  );
  useEffect(() => {
    const button = trigger.current;
    if (!button) return;
    const doc = button.ownerDocument;
    const win = doc.defaultView;
    const retire = () => {
      cancel();
      spaceBlocked.current = false;
    };
    const visibility = () => {
      if (doc.visibilityState === 'hidden') retire();
    };
    const focus = () => {
      if (!ownsFocus()) {
        cancel();
        suppressed.current = false;
        setOpen(false);
      }
    };
    const pointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!button.contains(target) && !panel.current?.contains(target)) {
        if (panel.current) dismiss();
        else cancel();
      }
    };
    doc.addEventListener('focusin', focus);
    doc.addEventListener('pointerdown', pointer);
    doc.addEventListener('visibilitychange', visibility);
    win?.addEventListener('blur', retire);
    return () => {
      doc.removeEventListener('focusin', focus);
      doc.removeEventListener('pointerdown', pointer);
      doc.removeEventListener('visibilitychange', visibility);
      win?.removeEventListener('blur', retire);
    };
  }, []);
  useEffect(() => {
    if (!open || !trigger.current || !panel.current) return;
    const button = trigger.current;
    const card = panel.current;
    const win = button.ownerDocument.defaultView;
    if (!win) return;
    // Hover opens without moving focus. Consume Escape before a containing
    // drawer handles the key, but leave focused marker and card keys local.
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        ownsFocus()
      ) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    button.ownerDocument.addEventListener('keydown', escape, true);
    const position = () => {
      const viewport = win.visualViewport;
      const height = viewport?.height ?? win.innerHeight;
      const top = viewport?.offsetTop ?? 0;
      const anchor = button.getBoundingClientRect();
      const bounds = card.getBoundingClientRect();
      // Scroll long sources inside the preview. Leave the marker reachable
      // using previewPosition's 6px gap and 8px viewport inset.
      const space = Math.max(anchor.top - top, top + height - anchor.bottom);
      // On very short screens prioritize enough room for Close and its padding.
      const maxHeight = Math.max(
        0,
        Math.min(previewSize, height - 16, Math.max(80, space - 14))
      );
      const inherited = win.getComputedStyle(button);
      setStyle({
        ...dialogPresentation(button),
        ...previewPosition(
          anchor,
          { width: bounds.width, height: Math.min(bounds.height, maxHeight) },
          {
            width: viewport?.width ?? win.innerWidth,
            height,
            left: viewport?.offsetLeft,
            top,
          },
          inherited.direction === 'rtl'
        ),
        direction: inherited.direction as 'rtl' | 'ltr',
        maxWidth: Math.max(0, (viewport?.width ?? win.innerWidth) - 16),
        maxHeight,
        fontFamily: inherited.fontFamily,
        // A superscript marker's small, single-line type is for the number alone.
        fontSize: 'var(--tplane-chat-font-size-sm, 0.875rem)',
        fontWeight: 400,
        lineHeight: 1.5,
        colorScheme: inherited.colorScheme,
        background:
          inherited.getPropertyValue('--tp-chat-surface').trim() ||
          inherited.getPropertyValue('--tplane-chat-surface').trim() ||
          inherited.getPropertyValue('--ds-surface').trim() ||
          'Canvas',
        // The active citation marker can have a different accent from the text.
        color:
          inherited.getPropertyValue('--tp-chat-text').trim() ||
          inherited.getPropertyValue('--tplane-chat-text').trim() ||
          inherited.getPropertyValue('--ds-text-primary').trim() ||
          inherited.color,
      });
    };
    position();
    const observer = win.ResizeObserver
      ? new win.ResizeObserver(position)
      : undefined;
    observer?.observe(card);
    observer?.observe(button);
    win.addEventListener('scroll', position, true);
    win.addEventListener('resize', position);
    win.visualViewport?.addEventListener('resize', position);
    win.visualViewport?.addEventListener('scroll', position);
    return () => {
      observer?.disconnect();
      button.ownerDocument.removeEventListener('keydown', escape, true);
      win.removeEventListener('scroll', position, true);
      win.removeEventListener('resize', position);
      win.visualViewport?.removeEventListener('resize', position);
      win.visualViewport?.removeEventListener('scroll', position);
    };
  }, [open, citation]);
  const href =
    citation.url === undefined ? undefined : markdownUrl(citation.url, 'link');
  const keyup = (event: React.KeyboardEvent<HTMLElement>) => {
    event.stopPropagation();
    if (
      event.key === ' ' &&
      (spaceBlocked.current ||
        event.defaultPrevented ||
        event.repeat ||
        event.nativeEvent.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey)
    )
      event.preventDefault();
    spaceBlocked.current = false;
  };
  const keydown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!open && event.key === 'Escape') return;
    event.stopPropagation();
    const ignored =
      event.defaultPrevented ||
      event.repeat ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!ignored) dismiss(true);
    } else if (event.key === 'Tab' && !ignored && open) {
      const controls = Array.from(
        panel.current?.querySelectorAll<HTMLElement>('button,a[href]') ?? []
      ).filter(available);
      if (event.target === trigger.current && !event.shiftKey) {
        event.preventDefault();
        controls[0]?.focus();
      } else if (event.target === controls[0] && event.shiftKey) {
        event.preventDefault();
        trigger.current?.focus();
      } else if (event.target === controls.at(-1) && !event.shiftKey) {
        event.preventDefault();
        const button = trigger.current;
        if (button) {
          const targets = Array.from(
            (button.closest('dialog') ?? button.ownerDocument).querySelectorAll<HTMLElement>(
              'button,a[href],input,textarea,select,[tabindex],[contenteditable]:not([contenteditable="false"]),summary,iframe,area[href],audio[controls],video[controls]'
            )
          )
            .filter(
              (target) =>
                (target.tabIndex >= 0 ||
                  (!target.hasAttribute('tabindex') &&
                    target.hasAttribute('contenteditable') &&
                    !target.parentElement?.closest(
                      '[contenteditable]:not([contenteditable="false"])'
                    ))) &&
                available(target) &&
                !panel.current?.contains(target)
            )
            .sort(
              (a, b) =>
                (a.tabIndex > 0 ? a.tabIndex : Infinity) -
                (b.tabIndex > 0 ? b.tabIndex : Infinity)
            );
          const next = targets[targets.indexOf(button) + 1];
          dismiss();
          next?.focus();
        }
      }
    } else if (event.key === ' ') {
      spaceBlocked.current = ignored || event.shiftKey;
      if (spaceBlocked.current) event.preventDefault();
    } else if (event.key === 'Enter' && (ignored || event.shiftKey))
      event.preventDefault();
  };
  return (
    <>
      <sup className="tp-markdown__citation">
        <button
          className="tp-markdown__citation-trigger"
          ref={trigger}
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onFocus={() => {
            cancel();
            if (!suppressed.current) setOpen(true);
          }}
          onBlur={(event) => {
            if (!event.relatedTarget) {
              cancel();
              setOpen(false);
              suppressed.current = false;
            }
          }}
          onPointerEnter={(event) => {
            // Layout can expose a stationary pointer after explicit dismissal.
            if (!suppressed.current) hover(event);
          }}
          onPointerMove={(event) => {
            if (suppressed.current) hover(event);
          }}
          onPointerLeave={leave}
          onKeyDown={keydown}
          onKeyUp={keyup}
          onClick={(event) => {
            event.stopPropagation();
            if (
              !event.defaultPrevented &&
              !event.altKey &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.shiftKey
            )
              activate();
          }}
        >
          [{citation.index}]
        </button>
      </sup>
      {open &&
        trigger.current &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="dialog"
            aria-label={`Source ${citation.index}`}
            onKeyDown={keydown}
            onKeyUp={keyup}
            onBlur={(event) => {
              if (!event.relatedTarget) {
                cancel();
                suppressed.current = false;
                setOpen(false);
              }
            }}
            onPointerEnter={cancel}
            onPointerLeave={leave}
            style={{
              position: 'fixed',
              zIndex: 1000,
              boxSizing: 'border-box',
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) auto',
              alignItems: 'center',
              gap: 12,
              width: previewSize,
              maxWidth: 'calc(100vw - 16px)',
              maxHeight: `min(${previewSize}px, 100dvh - 16px)`,
              overflow: 'auto',
              overflowWrap: 'anywhere',
              whiteSpace: 'pre-wrap',
              padding: 16,
              border: '1px solid var(--tp-chat-border, var(--tplane-chat-separator, GrayText))',
              borderRadius: 'var(--tplane-chat-radius-menu, 12px)',
              background: 'Canvas',
              color: 'CanvasText',
              boxShadow: 'var(--tplane-chat-elevation-float, 0 4px 16px #0003)',
              ...style,
            }}
          >
            <button
              type="button"
              style={{
                gridArea: '1 / 2',
                alignSelf: 'start',
                minHeight: 44,
                minWidth: 44,
                paddingInline: 10,
                font: 'inherit',
                color: 'inherit',
                background: 'transparent',
                border: '1px solid var(--tp-chat-border, var(--tplane-chat-separator, GrayText))',
                borderRadius: 'var(--tplane-chat-radius-button, 8px)',
                cursor: 'pointer',
              }}
              onClick={(event) => {
                event.stopPropagation();
                if (
                  !event.defaultPrevented &&
                  !event.altKey &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.shiftKey
                )
                  dismiss(true);
              }}
            >
              Close
            </button>
            <CitationSourceSummary citation={citation} />
            <h2 style={{ gridColumn: '1 / -1', margin: 0, fontSize: '1rem' }}>
              {citation.title ?? citation.url ?? `Source ${citation.index}`}
            </h2>
            <dl style={{ gridColumn: '1 / -1', margin: 0, display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <dt style={{ fontWeight: 600 }}>Index</dt>
                <dd style={{ margin: 0 }}>{citation.index}</dd>
              </div>
              {(['snippet', 'sourceType', 'publishedAt', 'url'] as const).map(
                (field) =>
                  citation[field] !== undefined && (
                    <div key={field}>
                      <dt style={{ fontWeight: 600 }}>
                        {
                          {
                            snippet: 'Snippet',
                            sourceType: 'Source type',
                            publishedAt: 'Published at',
                            url: 'URL',
                          }[field]
                        }
                      </dt>
                      <dd style={{ marginInlineStart: 0 }}>
                        {citation[field]}
                      </dd>
                    </div>
                  )
              )}
            </dl>
            {href !== undefined && (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  gridColumn: '1 / -1',
                  justifySelf: 'start',
                  color: 'var(--tp-chat-accent, var(--tplane-chat-primary, inherit))',
                }}
              >
                Open source
              </a>
            )}
          </div>,
          trigger.current.closest('dialog') ?? trigger.current.ownerDocument.body
        )}
    </>
  );
}
