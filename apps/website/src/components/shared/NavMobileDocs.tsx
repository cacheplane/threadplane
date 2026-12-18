import { usePathname } from 'next/navigation';
import { parseDocsNarrativePath } from '@threadplane/cockpit-registry/docs-routes';
import { trackCtaClick } from '../../lib/analytics/client';
import { getLibraryConfig } from '../../lib/docs-config';
import { DocsContextContent } from '../docs/DocsControlPlane';

export default function NavMobileDocs({
  onNavigate,
  onSearchHandoff,
}: {
  onNavigate: () => void;
  onSearchHandoff: () => void;
}) {
  const parts = parseDocsNarrativePath(usePathname())?.slug ?? [];
  // The docs index and adapter chooser have no active library.
  const [id, section, slug] = parts.length === 3 ? parts : [];
  const library = id ? getLibraryConfig(id)?.id ?? null : null;

  return (
    <div
      onClickCapture={(event) => {
        const link = (event.target as HTMLElement).closest<HTMLAnchorElement>(
          'a[data-docs-navlink]'
        );
        if (!link) return;
        trackCtaClick({
          surface: 'mobile_nav',
          destination_url: link.getAttribute('href') ?? link.href,
          cta_id: 'mobile_nav_docs_page',
          cta_text: link.textContent?.trim() ?? 'Docs page',
          library:
            library === 'langgraph' || library === 'render' ||
            library === 'chat' || library === 'ag-ui'
              ? library
              : 'unknown',
        });
      }}
    >
      <DocsContextContent
        activeLibrary={library}
        activeSection={section || 'getting-started'}
        activeSlug={slug || 'introduction'}
        mobile
        onNavigate={onNavigate}
        onSearchHandoff={onSearchHandoff}
      />
    </div>
  );
}
