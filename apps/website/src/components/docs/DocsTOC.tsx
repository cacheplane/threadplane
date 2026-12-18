'use client';
import { useEffect, useId, useRef, useState } from 'react';
import type { DocHeading } from '../../lib/extract-headings';

export function DocsTOC({
  headings,
  reserve = false,
}: {
  headings: Pick<DocHeading, 'id' | 'text' | 'level'>[];
  /** Hold the rail's place while its entries are still to come. */
  reserve?: boolean;
}) {
  const [measuredId, setActiveId] = useState('');
  // A clicked entry stays current until the reader scrolls on their own: the
  // jump leaves the section's first member above the reading line too.
  const [pinnedId, setPinnedId] = useState('');
  const activeId =
    pinnedId && headings.some((h) => h.id === pinnedId) ? pinnedId : measuredId;
  const pinRef = useRef('');
  pinRef.current = pinnedId;
  // True while the jump a click started is still scrolling.
  const jumpingRef = useRef(false);
  const settleRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const settle = () => {
    jumpingRef.current = false;
  };
  const armSettle = () => {
    clearTimeout(settleRef.current);
    settleRef.current = setTimeout(settle, 150);
  };
  const tocRef = useRef<HTMLElement>(null);
  const labelId = useId();

  useEffect(() => {
    if (headings.length === 0) return undefined;
    // "Current section" = the last heading above the reading line. Unlike an
    // IntersectionObserver band, this always yields an active item after a
    // jump-scroll or hash navigation, not only when a heading crosses the band.
    const rail = tocRef.current;
    const scrollRoot =
      rail?.closest<HTMLElement>('.docs-workspace-article') ?? null;

    let visible = false;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!visible) return;
      // The development article can stream after this rail hydrates. Resolve
      // headings when they arrive, then stop observing the article's DOM.
      const els = headings
        .map((h) => document.getElementById(h.id))
        .filter((el): el is HTMLElement => el !== null);
      if (els.length === headings.length) observer.disconnect();
      const line = scrollRoot
        ? scrollRoot.getBoundingClientRect().top + scrollRoot.clientHeight * 0.25
        : window.innerHeight * 0.25;
      let current = '';
      for (const el of els) {
        if (el.getBoundingClientRect().top <= line) current = el.id;
        else break;
      }
      setActiveId(current);
    };
    const onScroll = () => {
      if (visible && !frame) frame = requestAnimationFrame(update);
    };
    const observer = new MutationObserver(onScroll);
    // The outline is hidden on phones. Let the browser finish layout before
    // reading heading positions, and resume tracking if the rail appears.
    const track = (shown: boolean) => {
      if (visible === shown) return;
      visible = shown;
      if (!shown) {
        observer.disconnect();
        return;
      }
      observer.observe(scrollRoot ?? document.body, {
        childList: true,
        subtree: true,
      });
      update();
    };
    let size: ResizeObserver | undefined;
    if (rail && typeof ResizeObserver !== 'undefined') {
      size = new ResizeObserver(([entry]) => track(entry.contentRect.width > 0));
      size.observe(rail);
    } else {
      track(true);
    }
    const scrollTarget = scrollRoot ?? window;
    setPinnedId('');
    const unpin = () => {
      clearTimeout(settleRef.current);
      jumpingRef.current = false;
      setPinnedId('');
    };
    // Scrolls during the jump keep the pin; once it settles, any scroll (a
    // dragged scrollbar fires nothing else) releases it.
    const onPinScroll = () => {
      if (!pinRef.current) return;
      if (jumpingRef.current) armSettle();
      else setPinnedId('');
    };
    const onKey = (event: KeyboardEvent) => {
      if (
        [
          'PageUp',
          'PageDown',
          'Home',
          'End',
          'ArrowUp',
          'ArrowDown',
          ' ',
          'Spacebar',
        ].includes(event.key)
      )
        unpin();
    };
    scrollTarget.addEventListener('scroll', onPinScroll, { passive: true });
    scrollTarget.addEventListener('scrollend', settle);
    // Wheel or touch inside the rail scrolls the rail, not the article.
    const unpinOutsideRail = (event: Event) => {
      if (event.target instanceof Node && tocRef.current?.contains(event.target)) return;
      unpin();
    };
    scrollTarget.addEventListener('wheel', unpinOutsideRail, { passive: true });
    scrollTarget.addEventListener('touchmove', unpinOutsideRail, { passive: true });
    scrollTarget.addEventListener('keydown', onKey as EventListener);
    scrollTarget.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      size?.disconnect();
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      scrollTarget.removeEventListener('scroll', onScroll);
      clearTimeout(settleRef.current);
      scrollTarget.removeEventListener('scroll', onPinScroll);
      scrollTarget.removeEventListener('scrollend', settle);
      scrollTarget.removeEventListener('wheel', unpinOutsideRail);
      scrollTarget.removeEventListener('touchmove', unpinOutsideRail);
      scrollTarget.removeEventListener('keydown', onKey as EventListener);
      window.removeEventListener('resize', onScroll);
    };
  }, [headings]);

  // Keep the current entry in view when the outline is taller than the rail.
  // The rail's own scrollTop moves; scrollIntoView would move the article too.
  useEffect(() => {
    const rail = tocRef.current;
    if (!rail || !activeId || rail.scrollHeight <= rail.clientHeight) return;
    const link = rail.querySelector<HTMLElement>('a[data-active]');
    if (!link) return;
    const railBox = rail.getBoundingClientRect();
    const linkBox = link.getBoundingClientRect();
    if (linkBox.top < railBox.top || linkBox.bottom > railBox.bottom)
      rail.scrollTop +=
        linkBox.top - railBox.top - (rail.clientHeight - linkBox.height) / 2;
  }, [activeId]);

  if (headings.length === 0 && !reserve) return null;

  return (
    <aside ref={tocRef} id="docs-on-this-page" tabIndex={-1} className="hidden xl:block w-56 shrink-0 py-8 pl-8 pr-6 docs-toc">
      <p id={labelId} className="mb-3 docs-toc-label">On this page</p>
      <nav aria-labelledby={labelId} className="flex flex-col gap-0.5 docs-toc-nav">
        {headings.map((h) => (
          <a
            key={h.id}
            href={`#${h.id}`}
            className="text-sm transition-colors block docs-toc-link"
            data-level={h.level === 3 ? '3' : undefined}
            onClick={(event) => {
              if (
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                event.button !== 0 ||
                event.defaultPrevented
              )
                return;
              jumpingRef.current = true;
              armSettle();
              setPinnedId(h.id);
            }}
            data-active={activeId === h.id || undefined}>
            {h.text}
          </a>
        ))}
      </nav>
    </aside>
  );
}
