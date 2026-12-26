'use client';
import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { useIsomorphicLayoutEffect } from './isomorphic-layout-effect.js';
import { dialogPresentation } from './dialog-presentation.js';

/**
 * Private controlled anchored-menu engine shared by the chat menu and select.
 * It owns owner-document portal state, measured placement, roving focus and
 * dismissal; callers own roles, markup and what an activation means.
 */
export interface AnchoredMenuOptions {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly disabled?: boolean;
  /** Changes whenever the rendered entries change, to remeasure and recover focus. */
  readonly items: unknown;
  /** Preferred side of the anchor; the other side is used when it does not fit. */
  readonly side?: 'above' | 'below';
  readonly gap?: number;
  readonly anchorPoint?: { readonly x: number; readonly y: number } | null;
  readonly returnFocusTo?: HTMLElement | null;
  /** Entry focused by an ordinary opening; the first enabled entry otherwise. */
  readonly initialFocus?: (menu: HTMLElement) => HTMLElement | null | undefined;
  /** Text matched by typeahead for one entry; its text content otherwise. */
  readonly itemText?: (item: HTMLElement) => string;
}

/** Keystrokes further apart than this start a new typeahead search. */
const TYPEAHEAD_RESET_MS = 500;

function ancestors(anchor: HTMLElement): HTMLElement[] {
  const result: HTMLElement[] = [];
  for (let node: HTMLElement | null = anchor; node; node = node.parentElement)
    result.push(node);
  return result;
}
function available(anchor: HTMLElement): boolean {
  if (
    !anchor.isConnected ||
    anchor.matches(':disabled') ||
    !anchor.getClientRects().length
  )
    return false;
  const win = anchor.ownerDocument.defaultView;
  return (
    !!win &&
    ancestors(anchor).every((node) => {
      const style = win.getComputedStyle(node);
      return (
        !node.hidden &&
        !node.hasAttribute('inert') &&
        style.display !== 'none' &&
        !['hidden', 'collapse'].includes(style.visibility)
      );
    })
  );
}

export function useAnchoredMenu({
  open,
  onOpenChange,
  disabled,
  items,
  side = 'below',
  gap = 4,
  anchorPoint,
  returnFocusTo,
  initialFocus,
  itemText,
}: AnchoredMenuOptions) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onOpenChange, initialFocus, itemText });
  callbacks.current = { onOpenChange, initialFocus, itemText };
  const typed = useRef({ text: '', at: 0 });
  const [portal, setPortal] = useState<{
    document: Document;
    container: HTMLElement;
    style: CSSProperties;
  } | null>(null);
  const [placement, setPlacement] = useState<CSSProperties>({
    visibility: 'hidden',
  });
  const focusedPortal = useRef<typeof portal>(null);
  const suppressed = useRef(false);
  const restore = useRef(false);
  const context = useRef({ anchorPoint, returnFocusTo });
  context.current = { anchorPoint, returnFocusTo };
  const restoreTarget = useRef<HTMLElement | null | undefined>(null);
  const returningFocus = useRef(false);
  const focusInvoker = (target = context.current.returnFocusTo) => {
    const anchor = trigger.current;
    if (!anchor) return;
    returningFocus.current = true;
    try {
      if (
        target &&
        target.ownerDocument === anchor.ownerDocument &&
        available(target)
      ) {
        try {
          target.focus();
        } catch {
          /* Fall back when an invoker refuses focus. */
        }
        if (anchor.ownerDocument.activeElement === target) return;
      }
      if (available(anchor)) anchor.focus();
    } finally {
      returningFocus.current = false;
    }
  };
  const initial = useRef<'first' | 'last'>('first');
  const [openingRequest, setOpeningRequest] = useState(0);
  const focused = useRef<string | null>(null);
  const ownedFocus = useRef(false);
  const enabled = () =>
    Array.from(
      menu.current?.querySelectorAll<HTMLButtonElement>(
        'button:not(:disabled)'
      ) ?? []
    );
  const focusEdge = (edge: 'first' | 'last') => {
    const buttons = enabled();
    (
      buttons[edge === 'first' ? 0 : buttons.length - 1] ?? menu.current
    )?.focus();
  };
  const close = (returnFocus = false) => {
    typed.current.text = '';
    restore.current = returnFocus;
    if (returnFocus) restoreTarget.current = context.current.returnFocusTo;
    callbacks.current.onOpenChange(false);
  };
  const measure = () => {
    const anchor = trigger.current;
    const panel = menu.current;
    const win = portal?.document.defaultView;
    if (!anchor || !panel || !win) return;
    const viewport = win.visualViewport;
    const x = (viewport?.offsetLeft ?? 0) + 8;
    const y = (viewport?.offsetTop ?? 0) + 8;
    const roomX = Math.max(0, (viewport?.width ?? win.innerWidth) - 16);
    const roomY = Math.max(0, (viewport?.height ?? win.innerHeight) - 16);
    panel.style.setProperty('--tp-menu-width', `${roomX}px`);
    panel.style.setProperty('--tp-menu-height', `${roomY}px`);
    const rect = anchor.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const width = Math.min(box.width, roomX);
    const height = Math.min(box.height, roomY);
    const point = context.current.anchorPoint;
    const usePoint =
      point && Number.isFinite(point.x) && Number.isFinite(point.y);
    const rtl = portal.style.direction === 'rtl';
    const end = rtl ? rect.left : rect.right - width;
    const start = rtl ? rect.right - width : rect.left;
    const fits = (left: number) => left >= x && left + width <= x + roomX;
    const aligned = usePoint
      ? point.x - (rtl ? width : 0)
      : !fits(end) && fits(start)
      ? start
      : end;
    const below = (usePoint ? point.y : rect.bottom) + gap;
    const above = (usePoint ? point.y : rect.top) - height - gap;
    const preferred =
      side === 'above'
        ? above < y
          ? below
          : above
        : below + height > y + roomY
        ? above
        : below;
    const left = Math.max(x, Math.min(aligned, x + roomX - width));
    const top = Math.max(y, Math.min(preferred, y + roomY - height));
    setPlacement((previous) =>
      previous.visibility !== 'hidden' &&
      previous.left === left &&
      previous.top === top
        ? previous
        : { left, top }
    );
  };

  useIsomorphicLayoutEffect(() => {
    const anchor = trigger.current;
    if (!open) {
      if (restore.current && anchor) {
        const active = anchor.ownerDocument.activeElement;
        if (
          active === anchor.ownerDocument.body ||
          (active && menu.current?.contains(active))
        )
          focusInvoker(restoreTarget.current);
      }
      restoreTarget.current = null;
      restore.current = false;
      suppressed.current = false;
      ownedFocus.current = false;
      focused.current = null;
      focusedPortal.current = null;
      initial.current = 'first';
      setPortal(null);
      return;
    }
    if (!anchor || suppressed.current) return;
    if (!available(anchor)) {
      suppressed.current = true;
      setPortal(null);
      callbacks.current.onOpenChange(false);
      return;
    }
    setPlacement({ visibility: 'hidden' });
    setPortal({
      document: anchor.ownerDocument,
      container: anchor.closest('dialog') ?? anchor.ownerDocument.body,
      style: dialogPresentation(anchor),
    });
  }, [open, disabled, openingRequest]);

  useIsomorphicLayoutEffect(() => {
    measure();
    // Item updates can change the portal dimensions without a new open cycle.
  }, [portal, items, anchorPoint?.x, anchorPoint?.y]);

  useIsomorphicLayoutEffect(() => {
    if (!portal || !menu.current || !trigger.current) return;
    const anchor = trigger.current;
    const panel = menu.current;
    const doc = portal.document;
    const win = doc.defaultView;
    if (!win) return;
    const chain = ancestors(anchor);
    // Scroll events can arrive after the motion that preceded this opening.
    // Snapshot once, before menu focus, so only later ancestor motion dismisses.
    const openingScroll = new Map<Element, { top: number; left: number }>(
      chain.map((node) => [
        node,
        { top: node.scrollTop, left: node.scrollLeft },
      ])
    );
    const inside = (target: EventTarget | null) =>
      target instanceof win.Node &&
      (panel.contains(target) || anchor.contains(target));
    const outside = (event: Event) => {
      if (
        !returningFocus.current &&
        !event.defaultPrevented &&
        !inside(event.target)
      )
        close();
    };
    const scroll = (event: Event) => {
      if (
        event.defaultPrevented ||
        (event.target instanceof win.Node && panel.contains(event.target))
      )
        return;
      const target = event.target === doc ? doc.scrollingElement : event.target;
      if (target instanceof win.Element) {
        const original = openingScroll.get(target);
        if (
          original &&
          target.scrollTop === original.top &&
          target.scrollLeft === original.left
        )
          return;
      }
      close();
    };
    const suppress = () => {
      if (!suppressed.current) {
        suppressed.current = true;
        restore.current = false;
        setPortal(null);
        callbacks.current.onOpenChange(false);
      }
    };
    const check = () => {
      if (!available(anchor)) suppress();
      else measure();
    };
    const observer = new win.MutationObserver((records) => {
      if (!available(anchor)) suppress();
      else {
        const presentation = dialogPresentation(anchor);
        const presentationChanged = Object.entries(portal.style).some(
          ([name, value]) => Reflect.get(presentation, name) !== value
        );
        const themeAttributeChanged = records.some(
          (record) =>
            record.type === 'attributes' &&
            (record.attributeName === 'dir' ||
              record.attributeName === 'data-theme' ||
              record.attributeName === 'data-threadplane-chat-theme') &&
            record.oldValue !==
              (record.target as Element).getAttribute(record.attributeName)
        );
        if (presentationChanged || themeAttributeChanged) close();
        else measure();
      }
    });
    for (const node of chain)
      observer.observe(node, {
        attributes: true,
        attributeOldValue: true,
        childList: true,
      });
    const layout =
      typeof win.ResizeObserver === 'function'
        ? new win.ResizeObserver(check)
        : null;
    for (const node of chain) layout?.observe(node);
    layout?.observe(panel);
    doc.addEventListener('pointerdown', outside);
    doc.addEventListener('focusin', outside);
    doc.addEventListener('scroll', scroll, true);
    const resize = () => {
      check();
      close();
    };
    win.addEventListener('resize', resize);
    win.visualViewport?.addEventListener('resize', check);
    win.visualViewport?.addEventListener('scroll', check);
    return () => {
      observer.disconnect();
      layout?.disconnect();
      doc.removeEventListener('pointerdown', outside);
      doc.removeEventListener('focusin', outside);
      doc.removeEventListener('scroll', scroll, true);
      win.removeEventListener('resize', resize);
      win.visualViewport?.removeEventListener('resize', check);
      win.visualViewport?.removeEventListener('scroll', check);
    };
    // Opening is the focus boundary; callback/item rerenders must preserve focus.
  }, [portal]);

  useIsomorphicLayoutEffect(() => {
    if (
      !portal ||
      placement.visibility === 'hidden' ||
      focusedPortal.current === portal
    )
      return;
    focusedPortal.current = portal;
    const preferred =
      initial.current === 'first' && menu.current
        ? callbacks.current.initialFocus?.(menu.current)
        : null;
    if (preferred) preferred.focus();
    else focusEdge(initial.current);
    initial.current = 'first';
    // Placement must be visible in the committed DOM before browser focus.
  }, [portal, placement]);

  useIsomorphicLayoutEffect(() => {
    if (!portal || !ownedFocus.current || !menu.current) return;
    const doc = portal.document;
    const active = doc.activeElement;
    if (
      active !== doc.body &&
      active !== menu.current &&
      !menu.current.contains(active)
    )
      return;
    const survivor = enabled().find(
      (button) => button.dataset['itemId'] === focused.current
    );
    if (!survivor) focusEdge('first');
  }, [items, portal]);

  const effective = open && portal !== null && !suppressed.current;
  return {
    id,
    trigger,
    menu,
    /** Non-null whenever `effective` is true. */
    portal,
    placement,
    effective,
    close,
    triggerProps: {
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (!event.defaultPrevented) {
          initial.current = 'first';
          restore.current = true;
          callbacks.current.onOpenChange(!open);
        }
      },
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.defaultPrevented) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          event.stopPropagation();
          initial.current = event.key === 'ArrowUp' ? 'last' : 'first';
          if (effective) focusEdge(initial.current);
          else {
            // A render also settles refused requests, so their focus intent
            // cannot leak into a later ordinary or external opening.
            setOpeningRequest((request) => request + 1);
            callbacks.current.onOpenChange(true);
          }
        }
      },
    },
    menuProps: {
      onFocus: (event: FocusEvent<HTMLElement>) => {
        ownedFocus.current = true;
        focused.current =
          (event.target as HTMLElement).dataset['itemId'] ?? null;
        for (const button of enabled())
          button.tabIndex = button === (event.target as HTMLElement) ? 0 : -1;
      },
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (event.defaultPrevented) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close(true);
        } else if (event.key === 'Tab') {
          focusInvoker();
          close();
        } else if (
          ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
        ) {
          event.preventDefault();
          event.stopPropagation();
          typed.current.text = '';
          const buttons = enabled();
          const index = buttons.indexOf(
            (portal?.document.activeElement ?? null) as HTMLButtonElement
          );
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
              ? buttons.length - 1
              : (index +
                  (event.key === 'ArrowDown' ? 1 : -1) +
                  buttons.length) %
                buttons.length;
          (buttons[next] ?? menu.current)?.focus();
        } else if (
          // Space activates the focused entry, so it never joins a search.
          event.key.length === 1 &&
          event.key !== ' ' &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !event.nativeEvent.isComposing &&
          event.nativeEvent.keyCode !== 229
        ) {
          event.preventDefault();
          event.stopPropagation();
          const key = event.key.toLocaleLowerCase();
          const fresh = event.timeStamp - typed.current.at > TYPEAHEAD_RESET_MS;
          const text = (fresh ? '' : typed.current.text) + key;
          typed.current = { text, at: event.timeStamp };
          const buttons = enabled();
          const index = buttons.indexOf(
            (portal?.document.activeElement ?? null) as HTMLButtonElement
          );
          // Repeating one character cycles through the entries starting with it.
          const cycling = [...text].every((character) => character === key);
          const search = cycling ? key : text;
          const offset = cycling || text.length === 1 ? 1 : 0;
          for (let step = 0; step < buttons.length; step++) {
            const button =
              buttons[(index + offset + step + buttons.length) % buttons.length];
            const label = (
              callbacks.current.itemText?.(button) ??
              button.textContent ??
              ''
            )
              .trim()
              .toLocaleLowerCase();
            if (label.startsWith(search)) {
              button.focus();
              break;
            }
          }
        }
      },
    },
  };
}
