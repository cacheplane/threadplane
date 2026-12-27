'use client';

import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import Link from 'next/link';
import {
  Boxes,
  Braces,
  ChevronDown,
  ChevronRight,
  MessagesSquare,
  PanelsTopLeft,
  Rocket,
  Signpost,
} from 'lucide-react';
import { galleryDirectory, specialDocsPages } from '../../lib/docs-config';
import galleries from '../../lib/docs-galleries.json';
import { preferredDocsHref } from '../../lib/framework-preference';
import {
  galleryCatalogs,
  galleryGroups,
  galleryHref,
  type GalleryLibrary,
} from '../../lib/gallery-catalogs';
import type { DocsNavigationProps } from './DocsSidebar';
import { goToGalleryComponent, useGallerySelection } from './use-gallery';

type TreeProps = Pick<
  DocsNavigationProps,
  'framework' | 'onNavigate' | 'resolveHref'
> & {
  pathname: string | null;
};

const galleryIcons = { chat: MessagesSquare, a2ui: Boxes, render: Braces };

function plainClick(event: MouseEvent<HTMLAnchorElement>) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey
  );
}

export function DocsGalleryTree({
  framework = 'angular',
  pathname,
  onNavigate,
  resolveHref = (href) => href,
}: TreeProps) {
  const guides = [
    { path: preferredDocsHref(framework), title: 'Quickstart', icon: Rocket },
    {
      path: `/docs/${framework}/getting-started/workbench`,
      title: 'Learning workbench',
      icon: PanelsTopLeft,
    },
    ...specialDocsPages.map((page) => ({ ...page, icon: Signpost })),
  ];

  function pageLink(path: string) {
    return {
      href: resolveHref(path),
      'aria-current': pathname === path ? ('page' as const) : undefined,
      'data-active': pathname === path || undefined,
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        if (plainClick(event)) onNavigate?.();
      },
    };
  }

  return (
    <nav className="docs-gallery-tree" aria-label="More documentation">
      <h2 className="docs-gallery-caption">Get started</h2>
      {guides.map(({ path, title, icon: Icon }) => (
        <Link
          key={path}
          {...pageLink(path)}
          data-docs-navlink
          data-workspace-navigation-link
        >
          <Icon size={15} aria-hidden="true" />
          {title}
        </Link>
      ))}
      <h2>
        <Link
          {...pageLink(galleryDirectory.href)}
          className="docs-gallery-caption"
          data-docs-navlink
          data-workspace-navigation-link
        >
          {galleryDirectory.title}
        </Link>
      </h2>
      <div role="group" aria-label={galleryDirectory.title}>
        {(Object.keys(galleries) as GalleryLibrary[]).map((library) => {
          const { path, title, count } = galleries[library];
          const Icon = galleryIcons[library];
          return pathname === path ? (
            <ActiveGallery
              key={library}
              library={library}
              onNavigate={onNavigate}
              resolveHref={resolveHref}
            />
          ) : (
            <Link
              key={library}
              {...pageLink(path)}
              data-docs-navlink
              data-workspace-navigation-link
            >
              <Icon size={16} aria-hidden="true" />
              {title}
              <span className="docs-gallery-count" aria-hidden="true">
                {count}
              </span>
              <ChevronRight size={14} aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function ActiveGallery({
  library,
  onNavigate,
  resolveHref = (href) => href,
}: Pick<TreeProps, 'onNavigate' | 'resolveHref'> & {
  library: GalleryLibrary;
}) {
  const { catalog, name } = useGallerySelection(library);
  const { path, title } = galleries[library];
  const Icon = galleryIcons[library];
  const entries = galleryCatalogs[catalog];
  const groups: Record<string, readonly string[]> = galleryGroups[catalog];
  const current = useRef<HTMLAnchorElement>(null);
  const initial = {
    catalog,
    name,
    expanded: true,
    open: entries.find((entry) => entry.name === name)?.group,
  };
  const [branch, setBranch] = useState(initial);
  // Search, history and catalog switches can select a previously hidden row.
  if (branch.catalog !== catalog || branch.name !== name) {
    setBranch(initial);
  }
  useLayoutEffect(() => {
    current.current?.scrollIntoView?.({ block: 'nearest' });
  }, [catalog, name]);

  function navigate(event: MouseEvent<HTMLAnchorElement>, component: string) {
    if (!plainClick(event) || event.defaultPrevented) return;
    const mode = new URLSearchParams(window.location.search).get('mode');
    // Let Next handle route and mode changes. Same-page clicks update
    // the mounted gallery without a second navigation from the drawer.
    if (
      event.currentTarget.pathname === window.location.pathname &&
      (!mode || mode === 'docs')
    ) {
      event.preventDefault();
      goToGalleryComponent(library, component);
    }
    onNavigate?.();
  }

  const { expanded, open } = branch;
  return (
    <>
      <Link
        href={resolveHref(path)}
        data-docs-navlink
        data-active
        aria-current="page"
        aria-expanded={expanded}
        onClick={(event) => {
          if (!plainClick(event)) return;
          event.preventDefault();
          setBranch({ ...branch, expanded: !expanded });
        }}
      >
        <Icon size={16} aria-hidden="true" />
        {title}
        <span className="docs-gallery-count" aria-hidden="true">
          {entries.length}
        </span>
        {expanded ? (
          <ChevronDown size={14} aria-hidden="true" />
        ) : (
          <ChevronRight size={14} aria-hidden="true" />
        )}
      </Link>
      {expanded && (
        <div className="docs-gallery-branch">
          {Object.entries(groups).map(([group, names]) => (
            <div key={group}>
              <button
                type="button"
                className="docs-gallery-toggle"
                aria-expanded={open === group}
                onClick={() =>
                  setBranch({
                    ...branch,
                    open: open === group ? undefined : group,
                  })
                }
              >
                {open === group ? (
                  <ChevronDown size={14} aria-hidden="true" />
                ) : (
                  <ChevronRight size={14} aria-hidden="true" />
                )}
                {group}
                <span className="docs-gallery-count" aria-hidden="true">
                  {names.length}
                </span>
              </button>
              {open === group && (
                <div
                  className="docs-gallery-branch"
                  role="group"
                  aria-label={group}
                >
                  {names.map((component) => (
                    <Link
                      key={component}
                      href={resolveHref(galleryHref(catalog, component))}
                      className="docs-gallery-component"
                      data-docs-navlink
                      data-active={name === component || undefined}
                      aria-current={name === component ? 'location' : undefined}
                      ref={name === component ? current : undefined}
                      onClick={(event) => navigate(event, component)}
                    >
                      {component}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
