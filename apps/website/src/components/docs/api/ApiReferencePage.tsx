import { notFound } from 'next/navigation';
import {
  apiSourceUrl,
  readApiIndex,
  readApiSymbol,
  resolveApiPage,
} from '../../../lib/api-reference';
import {
  apiNavigationSymbol,
  apiSymbolListing,
  packApiSymbols,
} from '../../../lib/api-reference-model';
import { websitePageCatalog } from '../../../lib/growth/website-content';
import { getWebsiteWorkspacePage } from '../../../lib/workspace-page';
import { WebsiteWorkspace } from '../../workspace/WebsiteWorkspace';
import { ApiIndexView } from './ApiIndexView';
import { ApiSymbolView } from './ApiSymbolView';
import { ApiPageActions } from '../PageActions';
import { ApiOutlineRail } from './ApiOutlineRail';
import { apiOutline } from '../../../lib/api-reference-outline';
import { JsonLd } from '../../shared/JsonLd';
import { WebsiteSignals } from '../../shared/WebsiteSignals';
import { breadcrumbJsonLd } from '../../../lib/structured-data';

/** Register reference pages with the site's persistent docs workspace. */
export async function ApiReferencePage({
  segments = [],
}: {
  segments?: string[];
}) {
  const index = readApiIndex();
  const page = resolveApiPage(segments, index);
  if (!page) notFound();
  const pathname = `/docs/api${
    segments.length ? `/${segments.map(encodeURIComponent).join('/')}` : ''
  }`;
  const symbol =
    page.kind === 'symbol'
      ? readApiSymbol(page.entrypoint.id, page.symbol.name)
      : null;
  if (page.kind === 'symbol' && !symbol) notFound();
  const title = symbol?.name ?? page.entrypoint?.importPath ?? 'API Reference';
  const entrypoint = page.entrypoint;
  const framework =
    entrypoint?.framework === 'react'
      ? 'react'
      : entrypoint?.framework === 'angular'
      ? 'angular'
      : undefined;
  const workspace = await getWebsiteWorkspacePage({
    docsPath: pathname,
    title,
    framework,
  });
  // The rail and the header menu read the outline from the rendered sections;
  // the server only decides whether the page is long enough to have one.
  const outline = symbol ? apiOutline(symbol).length > 0 : false;
  // An index page searches every export, so it carries them all, once: the
  // sidebar reads the same array. A symbol page lists one import path in its
  // sidebar and carries only that one. Either way the listings travel packed,
  // and the import paths not at all: the docs bundle already holds them.
  const listings = symbol
    ? null
    : packApiSymbols(index.symbols.map(apiSymbolListing));
  const contextTrail = [
    { label: 'Docs', href: '/docs' },
    {
      label: 'API Reference',
      ...(segments.length ? { href: '/docs/api' } : {}),
    },
    ...(entrypoint
      ? [
          {
            label: entrypoint.importPath,
            ...(symbol ? { href: `/docs/api/${entrypoint.id}` } : {}),
          },
        ]
      : []),
    ...(symbol ? [{ label: symbol.name }] : []),
  ];
  const docsSlot = (
    <div className="docs-workspace-article api-reference-article">
      <div
        className="api-reference-page"
        data-api-page={symbol ? 'symbol' : entrypoint ? 'entrypoint' : 'index'}
      >
        {symbol && entrypoint ? (
          <ApiSymbolView symbol={symbol} entrypoint={entrypoint} />
        ) : (
          <article>
            <h1>{title}</h1>
            <p>
              Explore the exported APIs for Angular, React, and shared
              TypeScript libraries.
            </p>
            {entrypoint?.status === 'development' ? (
              <div className="api-reference-notice">
                <strong>Unpublished development API.</strong> This package is
                under development.
              </div>
            ) : null}
            {entrypoint &&
            !index.symbols.some(
              (item) => item.entrypointId === entrypoint.id
            ) ? (
              <p>This reserved entrypoint has no exported declarations.</p>
            ) : null}
            <ApiIndexView
              standalone
              key={entrypoint?.id ?? 'all'}
              index={{ symbols: listings ?? [] }}
              entrypointId={entrypoint?.id}
            />
          </article>
        )}
      </div>
      {outline ? <ApiOutlineRail key={pathname} /> : null}
    </div>
  );
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Docs', pathname: '/docs' },
          { name: 'API Reference', pathname: '/docs/api' },
          ...(entrypoint
            ? [
                {
                  name: entrypoint.importPath,
                  pathname: `/docs/api/${entrypoint.id}`,
                },
              ]
            : []),
          ...(symbol ? [{ name: symbol.name, pathname: symbol.href }] : []),
        ])}
      />
      <WebsiteSignals catalog={websitePageCatalog(pathname)} />
      <WebsiteWorkspace
        {...workspace}
        routePath={pathname}
        framework={framework}
        docsSlot={docsSlot}
        apiSlot={docsSlot}
        defaultMode="API"
        contextTrail={contextTrail}
        pageActions={
          <ApiPageActions
            markdownUrl={`/api/markdown/api${
              entrypoint ? `/${entrypoint.id}` : ''
            }${symbol ? `/${encodeURIComponent(symbol.name)}` : ''}`}
            sourceUrl={symbol ? apiSourceUrl(symbol.source) : null}
            outline={outline}
          />
        }
        docsContext={{
          scope: framework ?? 'shared',
          currentPath: pathname,
          activeLibrary: null,
          activeSection: 'api',
          activeSlug: segments.at(-1) ?? '',
          apiContext: {
            ...(listings
              ? { symbols: listings }
              : {
                  symbols: packApiSymbols(
                    index.symbols
                      .filter((item) => item.entrypointId === entrypoint?.id)
                      .map(apiNavigationSymbol)
                  ),
                  symbolsEntrypointId: entrypoint?.id,
                }),
            activeHref: pathname,
          },
        }}
      />
    </>
  );
}
