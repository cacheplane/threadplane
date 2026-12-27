import type { ReactNode } from 'react';
import { WebsiteWorkspace } from '../../../components/workspace/WebsiteWorkspace';
import { galleryDirectory } from '../../../lib/docs-config';
import galleries from '../../../lib/docs-galleries.json';
import { getWebsiteWorkspacePage } from '../../../lib/workspace-page';

export async function GalleryWorkspace({
  library,
  children,
}: {
  library?: keyof typeof galleries;
  children: ReactNode;
}) {
  const gallery = library && galleries[library];
  const pathname = gallery ? gallery.path : galleryDirectory.href;
  const title = gallery ? gallery.title : galleryDirectory.title;
  const workspace = await getWebsiteWorkspacePage({
    docsPath: pathname,
    title,
  });
  return (
    <WebsiteWorkspace
      {...workspace}
      routePath={pathname}
      docsSlot={children}
      contextTrail={[
        { label: 'Docs', href: '/docs' },
        ...(gallery
          ? [{ label: galleryDirectory.title, href: galleryDirectory.href }]
          : []),
        { label: title },
      ]}
      docsContext={{
        scope: 'shared',
        currentPath: pathname,
        activeLibrary: null,
        activeSection: '',
        activeSlug: '',
      }}
    />
  );
}
