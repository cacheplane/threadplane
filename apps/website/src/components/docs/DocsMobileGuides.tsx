'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  galleryDirectory,
  getFrameworkDocsConfig,
  specialDocsPages,
  type DocsSection,
  type LibraryId,
} from '../../lib/docs-config';
import { preferredDocsHref } from '../../lib/framework-preference';
import type { DocsNavigationProps } from './DocsSidebar';

type Level = { kind: 'libraries' } | { kind: 'library'; id: LibraryId };

/** What to focus once the next level has rendered. */
type FocusRequest = 'back' | 'heading' | { row: string } | null;

function pageCount(sections: readonly DocsSection[]) {
  return sections
    .filter((section) => section.id !== 'migrations')
    .reduce(
      (total, section) => total + section.pages.filter((page) => page.href).length,
      0
    );
}

/**
 * Guides for the phone menu: one level at a time, built from the data
 * `DocsNavigation` reads. Level 1 lists the libraries, level 2 one library's
 * pages grouped by section. Drilling and going back never close the menu.
 */
export function DocsMobileGuides({
  framework = 'angular',
  activeLibrary,
  activeSection,
  activeSlug,
  onNavigate,
  resolveHref = (href) => href,
}: Pick<
  DocsNavigationProps,
  | 'framework'
  | 'activeLibrary'
  | 'activeSection'
  | 'activeSlug'
  | 'onNavigate'
  | 'resolveHref'
>) {
  const pathname = usePathname() ?? '';
  const libraries = getFrameworkDocsConfig(framework);
  const migrations = libraries
    .find((library) => library.id === 'chat')
    ?.sections.find((section) => section.id === 'migrations');
  const [level, setLevel] = useState<Level>(() =>
    activeLibrary && libraries.some((library) => library.id === activeLibrary)
      ? { kind: 'library', id: activeLibrary }
      : { kind: 'libraries' }
  );
  const [direction, setDirection] = useState<'forward' | 'back' | 'none'>('none');
  const root = useRef<HTMLDivElement>(null);
  const focusRequest = useRef<FocusRequest>(null);
  // Scroll offsets of the levels left by drilling in, restored on the way back.
  const positions = useRef(new Map<string, number>());
  const levelKey = level.kind === 'libraries' ? 'libraries' : level.id;
  // On phones the Browse panel around this level is the scroller.
  const scroller = () =>
    root.current?.closest<HTMLElement>('[data-docs-mobile-scroller]') ?? null;

  // Place the new level and move focus after a level change so keyboard and
  // screen-reader users are not left on an element that was removed. Drilling
  // in starts at the top, or centred on the current page; going back returns
  // to where the reader left the level, with the focused row in view.
  useLayoutEffect(() => {
    const container = root.current;
    if (!container) return;
    const request = focusRequest.current;
    focusRequest.current = null;
    // Every request other than 'back' comes from the back button.
    const returning = request !== null && request !== 'back';
    const panel = scroller();
    if (panel && request) {
      panel.scrollTop = returning ? positions.current.get(levelKey) ?? 0 : 0;
    }
    let focused: HTMLElement | undefined;
    if (request === 'back') {
      focused =
        container.querySelector<HTMLElement>('[data-docs-mobile-back]') ?? undefined;
    } else if (request === 'heading') {
      focused =
        container.querySelector<HTMLElement>('[data-docs-mobile-heading]') ?? undefined;
    } else if (request) {
      focused = Array.from(
        container.querySelectorAll<HTMLElement>('[data-docs-mobile-row]')
      ).find((row) => row.dataset.docsMobileRow === request.row);
    }
    focused?.focus({ preventScroll: true });
    if (returning) {
      if (typeof focused?.scrollIntoView === 'function') {
        focused.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    const current = container.querySelector<HTMLElement>('[aria-current="page"]');
    if (typeof current?.scrollIntoView === 'function') {
      current.scrollIntoView({ block: 'nearest' });
    }
  }, [levelKey]);

  const drill = (id: LibraryId) => {
    const panel = scroller();
    if (panel) positions.current.set(levelKey, panel.scrollTop);
    focusRequest.current = 'back';
    setDirection('forward');
    setLevel({ kind: 'library', id });
  };
  const back = () => {
    focusRequest.current =
      level.kind === 'library' ? { row: `library:${level.id}` } : 'heading';
    setDirection('back');
    setLevel({ kind: 'libraries' });
  };

  if (level.kind === 'library') {
    const library = libraries.find((candidate) => candidate.id === level.id);
    const sections = [
      ...(library?.sections.filter((section) => section.id !== 'migrations') ?? []),
      ...(migrations ? [migrations] : []),
    ].filter((section) => section.pages.some((page) => page.href));
    return (
      <div ref={root} className="docs-mobile-level" data-direction={direction} data-docs-mobile-level="library">
        <button type="button" className="docs-mobile-back" data-docs-mobile-back onClick={back}>
          <ChevronLeft size={16} aria-hidden="true" />
          <span>All guides</span>
        </button>
        <h2 className="docs-mobile-heading" data-docs-mobile-heading tabIndex={-1}>
          {library?.title}
        </h2>
        {sections.map((section) => (
          <section key={section.id} data-docs-mobile-section={section.id} aria-label={section.title}>
            <p className="docs-mobile-group" aria-hidden="true">{section.title}</p>
            {section.pages.map((page) => {
              if (!page.href) return null;
              // Page slugs repeat across libraries ("Introduction"), so the
              // library must match too. Migrations belong to Chat and are
              // listed under every library.
              const current =
                page.section === activeSection &&
                page.slug === activeSlug &&
                (section.id === 'migrations'
                  ? activeLibrary === 'chat'
                  : level.id === activeLibrary);
              return (
                <Link
                  key={`${page.section}/${page.slug}`}
                  href={resolveHref(page.href)}
                  className="docs-mobile-row"
                  data-docs-navlink
                  data-workspace-navigation-link
                  data-current={current || undefined}
                  aria-current={current ? 'page' : undefined}
                  onClick={onNavigate}
                >
                  {page.title}
                </Link>
              );
            })}
          </section>
        ))}
      </div>
    );
  }

  const quickstart = preferredDocsHref(framework);
  const more = [
    { href: quickstart, title: 'Quickstart' },
    {
      href: `/docs/${framework}/getting-started/workbench`,
      title: 'Learning workbench',
    },
    galleryDirectory,
    ...specialDocsPages.map((page) => ({ href: page.path, title: page.title })),
  ];
  return (
    <div ref={root} className="docs-mobile-level" data-direction={direction} data-docs-mobile-level="libraries">
      <h2 className="docs-mobile-group docs-mobile-heading" data-docs-mobile-heading tabIndex={-1}>
        {framework === 'react' ? 'React' : 'Angular'}
      </h2>
      {libraries.map((library) => (
        <button
          key={library.id}
          type="button"
          className="docs-mobile-row"
          data-docs-mobile-row={`library:${library.id}`}
          onClick={() => drill(library.id)}
        >
          <span className="docs-mobile-row-label">{library.title}</span>
          <span className="docs-mobile-row-count">{pageCount(library.sections)}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      ))}
      <nav aria-label="More documentation">
        <p className="docs-mobile-group" aria-hidden="true">More</p>
        {more.map((item) => {
          const current = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={resolveHref(item.href)}
              className="docs-mobile-row"
              data-docs-navlink
              data-workspace-navigation-link
              data-current={current || undefined}
              aria-current={current ? 'page' : undefined}
              onClick={onNavigate}
            >
              {item.title}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
