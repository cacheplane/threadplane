'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bot,
  Check,
  Code2,
  Copy,
  FileText,
  ListTree,
  SquarePen,
} from 'lucide-react';
import { useWorkspaceToolbarMenu } from '@threadplane/workspace-react';
import { analyticsEvents } from '../../lib/analytics/events';
import { track } from '../../lib/analytics/client';
import type { DocHeading } from '../../lib/extract-headings';
import { SITE_ORIGIN } from '../../lib/site-origin';
import { readApiOutline } from './api/api-outline-dom';

/*
 * The current page's actions, as items of the workspace header menu.
 *
 * These components render `role="menuitem"` rows and nothing else: the header
 * owns the trigger, the popup, its keyboard model and dismissal. A row that is
 * finished once activated (a link) closes the menu through
 * `useWorkspaceToolbarMenu()`; "On this page" and "Copy page as Markdown" keep
 * it open so the headings and the "Copied" confirmation can be read.
 */

const GITHUB_EDIT_BASE =
  'https://github.com/cacheplane/threadplane/edit/main/apps/website/content/docs';

const ICON_SIZE = 17;

function PageActionLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const menu = useWorkspaceToolbarMenu();
  return (
    <a
      role="menuitem"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => menu?.close()}
    >
      {icon}
      <span>{children}</span>
    </a>
  );
}

/** Copies the Markdown rendition served at `markdownUrl` to the clipboard. */
function CopyMarkdownAction({
  markdownUrl,
  surface = 'docs',
}: {
  markdownUrl: string;
  surface?: 'docs' | 'api';
}) {
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    []
  );

  const copyMarkdown = async () => {
    try {
      const response = await fetch(markdownUrl);
      if (!response.ok) throw new Error(String(response.status));
      await navigator.clipboard.writeText(await response.text());
      track(analyticsEvents.docsCopyCodeClick, {
        surface,
        cta_id: 'copy_page_markdown',
      });
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button type="button" role="menuitem" onClick={() => void copyMarkdown()}>
      {copied ? (
        <Check size={ICON_SIZE} aria-hidden="true" />
      ) : (
        <Copy size={ICON_SIZE} aria-hidden="true" />
      )}
      <span>{copied ? 'Copied' : 'Copy page as Markdown'}</span>
    </button>
  );
}

function ViewMarkdownAction({
  markdownUrl,
  children,
}: {
  markdownUrl: string;
  children: ReactNode;
}) {
  return (
    <PageActionLink
      href={markdownUrl}
      icon={<FileText size={ICON_SIZE} aria-hidden="true" />}
    >
      {children}
    </PageActionLink>
  );
}

/** A visible section label, shown only in the phone sheet. */
function SheetLabel({ children }: { children: ReactNode }) {
  return (
    <div data-workspace-toolbar-group-label aria-hidden="true">
      {children}
    </div>
  );
}

/** Labels the page actions that follow, in the sheet only. */
function PageLabel() {
  return useWorkspaceToolbarMenu()?.presentation === 'sheet' ? (
    <SheetLabel>Page</SheetLabel>
  ) : null;
}

/** What an "On this page" entry needs; a docs heading carries more. */
export type PageHeading = Pick<DocHeading, 'id' | 'text' | 'level'>;

/**
 * Hands off to the "On this page" rail where the page shows one, and lists the
 * headings inside the menu where it does not.
 */
function OnThisPageAction({
  headings,
}: {
  /** The list, or how to read it from the page when it is asked for. */
  headings: PageHeading[] | (() => PageHeading[]);
}) {
  const menu = useWorkspaceToolbarMenu();
  const [shown, setShown] = useState<PageHeading[] | null>(null);
  const showHeadings = shown !== null;
  const sheet = menu?.presentation === 'sheet';
  // In the sheet the list is the section itself, not a toggle. The menu only
  // mounts after a tap, so the page (and the API outline) is already there.
  const [sheetHeadings] = useState<PageHeading[] | null>(() =>
    sheet ? (typeof headings === 'function' ? headings() : headings) : null
  );

  const openOnThisPage = () => {
    const toc = document.getElementById('docs-on-this-page');
    if (toc && toc.getClientRects().length > 0) {
      menu?.close({ restoreFocus: false });
      toc.focus();
      return;
    }
    setShown(typeof headings === 'function' ? headings() : headings);
  };

  if (sheet) {
    return (
      <>
        {sheetHeadings?.length ? (
          <>
            <SheetLabel>On this page</SheetLabel>
            {/* The visible label is aria-hidden, so the list carries its own name. */}
            <div role="group" aria-label="On this page" className="docs-page-actions-headings">
              {sheetHeadings.map((heading) => (
                <a
                  key={heading.id}
                  role="menuitem"
                  href={`#${heading.id}`}
                  data-level={heading.level}
                  onClick={() => menu?.close()}
                  className="docs-page-actions-heading"
                >
                  {heading.text}
                </a>
              ))}
            </div>
          </>
        ) : null}
        <PageLabel />
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        role="menuitem"
        aria-expanded={showHeadings || undefined}
        onClick={openOnThisPage}
      >
        <ListTree size={ICON_SIZE} aria-hidden="true" />
        <span>On this page</span>
      </button>
      {showHeadings ? (
        <div className="docs-page-actions-headings">
          {shown.map((heading) => (
            <a
              key={heading.id}
              role="menuitem"
              href={`#${heading.id}`}
              data-level={heading.level}
              onClick={() => menu?.close()}
              className="docs-page-actions-heading"
            >
              {heading.text}
            </a>
          ))}
        </div>
      ) : null}
    </>
  );
}

interface Props {
  /** Canonical narrative path, without /docs/. */
  documentPath: string;
  source: string;
  headings: PageHeading[];
}

/** Header-menu actions for a narrative docs article. */
export function PageActions({ documentPath: path, source, headings }: Props) {
  const pageUrl = `${SITE_ORIGIN}/docs/${path}`;
  const markdownUrl = `/api/markdown/${path}`;
  const chatgptUrl = `https://chatgpt.com/?hints=search&q=${encodeURIComponent(
    `Read this Threadplane docs page and help me apply it to my project: ${pageUrl}`
  )}`;
  const githubUrl = `${GITHUB_EDIT_BASE}/${source}`;

  return (
    <>
      <OnThisPageAction headings={headings} />
      <CopyMarkdownAction markdownUrl={markdownUrl} />
      <PageActionLink
        href={chatgptUrl}
        icon={<Bot size={ICON_SIZE} aria-hidden="true" />}
      >
        Open in ChatGPT
      </PageActionLink>
      <ViewMarkdownAction markdownUrl={markdownUrl}>
        View as Markdown
      </ViewMarkdownAction>
      <PageActionLink
        href={githubUrl}
        icon={<SquarePen size={ICON_SIZE} aria-hidden="true" />}
      >
        Edit on GitHub
      </PageActionLink>
    </>
  );
}

/** Header-menu actions for a generated API reference page. */
export function ApiPageActions({
  markdownUrl,
  sourceUrl,
  outline = false,
}: {
  /** The page's Markdown rendition, under /api/markdown/api. */
  markdownUrl: string;
  /** The declaration on GitHub; symbol pages only. */
  sourceUrl?: string | null;
  /** Whether the symbol page is long enough to have an outline. */
  outline?: boolean;
}) {
  return (
    <>
      {outline ? <OnThisPageAction headings={readApiOutline} /> : <PageLabel />}
      <CopyMarkdownAction markdownUrl={markdownUrl} surface="api" />
      <ViewMarkdownAction markdownUrl={markdownUrl}>
        View as Markdown
      </ViewMarkdownAction>
      {sourceUrl ? (
        <PageActionLink
          href={sourceUrl}
          icon={<Code2 size={ICON_SIZE} aria-hidden="true" />}
        >
          View source
        </PageActionLink>
      ) : null}
    </>
  );
}
