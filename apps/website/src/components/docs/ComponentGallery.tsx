'use client';

import { useContext, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { WebsiteWorkspaceLayoutContext } from '../workspace/WebsiteWorkspaceRoot';
import galleries from '../../lib/docs-galleries.json';
import { useDocsFramework } from '../../lib/use-docs-framework';
import { goToGalleryComponent, useGallerySelection } from './use-gallery';

export function ComponentGallery({
  library,
  workspace = false,
}: {
  library: keyof typeof galleries;
  workspace?: boolean;
}) {
  const layout = useContext(WebsiteWorkspaceLayoutContext);
  const framework = useDocsFramework(usePathname());
  const selection = useGallerySelection(library);
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const className = workspace
    ? 'docs-gallery-browser'
    : 'docs-component-gallery';
  useEffect(() => {
    if (!workspace) return;
    function findComponent(event: KeyboardEvent) {
      if (
        event.key !== '/' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable ||
            event.target.matches('input,textarea,select'))) ||
        document.querySelector(
          'dialog[open], [aria-modal="true"]:not(dialog, [hidden])'
        ) ||
        !frame.current?.getClientRects().length
      )
        return;
      event.preventDefault();
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', metaKey: true })
      );
    }
    document.addEventListener('keydown', findComponent);
    return () => document.removeEventListener('keydown', findComponent);
  }, [workspace]);

  // Keep the mounted docs workspace when following a guide or API link.
  function navigate(event: MouseEvent) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>(
      'a[target="_top"]'
    );
    if (link?.origin !== location.origin || !link.pathname.startsWith('/docs/'))
      return;
    event.preventDefault();
    if (workspace && link.pathname === galleries[library].path && link.hash) {
      goToGalleryComponent(library, link.hash.slice(1).split('/').at(-1) ?? '');
    } else {
      router.push(link.pathname + link.search + link.hash);
    }
  }

  // Reserve the same space through the handoff to the persistent docs shell.
  if (layout?.activeToken === null) {
    return <div className={className} aria-hidden="true" />;
  }
  const gallery = galleries[library];
  const label = framework === 'react' ? 'React' : 'Angular';
  return (
    <iframe
      key={gallery.entry}
      ref={frame}
      title={label + ' ' + gallery.title + ' component gallery'}
      src={gallery.entry + (workspace ? '?workspace' : '?embed')}
      data-framework={framework}
      data-component={workspace ? selection.name : undefined}
      data-catalog={
        workspace && library === 'a2ui'
          ? selection.catalog === 'foundation'
            ? 'Foundation'
            : 'Basic'
          : undefined
      }
      data-opt-in={workspace && selection.needsOptIn ? 'required' : undefined}
      loading={workspace ? 'eager' : 'lazy'}
      className={className}
      onLoad={(event) =>
        event.currentTarget.contentDocument?.addEventListener('click', navigate)
      }
    />
  );
}
