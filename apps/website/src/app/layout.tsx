import type { Metadata } from 'next';
import Script from 'next/script';
import { Hanken_Grotesk, Inter, JetBrains_Mono } from 'next/font/google';
import '@threadplane/design-tokens/tokens.css';
import './global.css';
import { Nav } from '../components/shared/Nav';
import { getGitHubStars } from '../lib/github';
import { SiteFooter } from '../components/shared/SiteFooter';
import { AnnouncementToast } from '../components/shared/AnnouncementToast';
import { WebsiteWorkspaceRoot } from '../components/workspace/WebsiteWorkspaceRoot';
import { JsonLd } from '../components/shared/JsonLd';
import { rootJsonLd } from '../lib/structured-data';
import {
  DEFAULT_META_DESCRIPTION,
  DEFAULT_SOCIAL_IMAGE_META,
  LONG_SUBHEAD,
  PRIMARY_TAGLINE,
  SITE_NAME,
  SITE_ORIGIN,
  SITE_X_CREATOR,
  SITE_X_SITE,
} from '../lib/site-metadata';
import { getFormPolicy } from '../lib/growth/form-policy';
import { WebsiteSignals } from '../components/shared/WebsiteSignals';
import { PreAnalyticsBeacon } from '../components/shared/PreAnalyticsBeacon';
import { EngagedTimeSignal } from '../components/shared/EngagedTimeSignal';
import { websiteShellCatalog } from '../lib/growth/website-content';

/* The LLA family face is shared by headings, prose and navigation. Only
 * normal text is preloaded; italic, code and diagram faces load on demand.
 * Keeping display as a CSS alias avoids downloading a second headline face.
 *
 * Keep the first readable prose face on slow connections. A late swap
 * can make the docs workspace repaint the opening paragraph at a larger
 * size when it takes over from the server article. */
const sans = Hanken_Grotesk({
  subsets: ['latin'],
  style: ['normal'],
  display: 'optional',
  // Use a native sans-serif fallback even on devices without Arial.
  fallback: ['system-ui', 'sans-serif'],
  variable: '--font-sans',
});

/* A separate instance keeps italics off the critical preload path. */
const sansItalic = Hanken_Grotesk({
  subsets: ['latin'],
  style: ['italic'],
  variable: '--font-sans-italic',
  preload: false,
});

/**
 * Inter is retained for diagrams only, and MUST be loaded here rather than
 * left to theme.css. theme.css's `Inter, system-ui` stack only names the
 * family; this loader is what actually ships the font file. Without it no
 * `Inter` face exists and diagrams silently fall back to system-ui. (Older
 * next/font versions also registered hashed family names, which a raw stack
 * could never match; next/font 16 registers the real name, `Inter`.) Diagram
 * geometry is pinned to Inter's metrics — see the FONTS note in
 * src/styles/ui.css and e2e/home-architecture.spec.ts.
 */
const diagram = Inter({
  subsets: ['latin'],
  variable: '--font-diagram',
  // Not preloaded. A preload makes the file a High-priority request at the
  // same instant as the hero poster, and on a phone that is a straight fight
  // for bandwidth with the LCP image — 47KB of a face no hero text uses. Left
  // unpreloaded, it still loads the moment a diagram lays out, behind the
  // size-adjusted fallback next/font generates; the diagram e2e already waits
  // on document.fonts.ready. e2e/home-bundle.spec.ts budgets the preloads.
  preload: false,
});

const mono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  // Code loads when it is needed; only the normal Hanken face is preloaded.
  preload: false,
  // next/font's generated fallback for this face is `local(Arial)` — a
  // PROPORTIONAL font scaled to stand in for a monospace one. Harmless while
  // the face was preloaded; without the preload, code blocks and the eyebrow
  // would briefly render in Arial with their columns misaligned. A real
  // monospace stack keeps the grid while JetBrains Mono loads.
  adjustFontFallback: false,
  // Resolve Menlo directly on Macs before probing the system aliases. This
  // keeps code-heavy articles from paying for multiple font lookups at paint.
  fallback: ['Menlo', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: PRIMARY_TAGLINE,
  description: DEFAULT_META_DESCRIPTION,
  openGraph: {
    title: 'Threadplane',
    description: LONG_SUBHEAD,
    type: 'website',
    siteName: SITE_NAME,
    url: '/',
    images: [DEFAULT_SOCIAL_IMAGE_META],
  },
  twitter: {
    card: 'summary_large_image',
    site: SITE_X_SITE,
    creator: SITE_X_CREATOR,
    title: 'Threadplane',
    description: LONG_SUBHEAD,
    images: [DEFAULT_SOCIAL_IMAGE_META],
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const formPolicy = getFormPolicy();
  // Use the same year for prerendered HTML and hydration across time zones.
  const copyrightYear = new Date().getUTCFullYear();
  const githubStars = await getGitHubStars();
  return (
    <html
      lang="en"
      className={`${sans.variable} ${sansItalic.variable} ${diagram.variable} ${mono.variable}`}
    >
      <body>
        {/*
          First in <body> so it is armed while the HTML is still parsing, before
          any bundle loads. It records visitors who leave before PostHog has
          initialized; instrumentation-client.ts disarms it once PostHog runs.
        */}
        <PreAnalyticsBeacon />
        {/* Next resumes in a new task after an inline beforeInteractive script.
            Keep this local so separating React DOM setup (instrumentation-client)
            from router startup never adds a network round trip. */}
        <Script id="renderer-ready" strategy="beforeInteractive">
          {`performance.mark('threadplane:renderer-ready')`}
        </Script>
        {/*
          Site-wide structured data, mounted once here so it is present on every
          route. Per-route nodes (BlogPosting, TechArticle) reference the
          Organization by `@id`; those references only resolve because this
          renders alongside them. `rootJsonLd()` is a single `@graph` for that
          reason — do not mount its component builders individually.
        */}
        <JsonLd data={rootJsonLd()} />
        <WebsiteSignals catalog={websiteShellCatalog()} />
        <EngagedTimeSignal />
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        <Nav starCount={githubStars?.toLocaleString('en-US')} />
        <div id="site-content">
          <main id="main-content" tabIndex={-1}>
            <WebsiteWorkspaceRoot>{children}</WebsiteWorkspaceRoot>
          </main>
          <SiteFooter formPolicy={formPolicy} copyrightYear={copyrightYear} />
          <div data-announcement-region="">
            <AnnouncementToast formPolicy={formPolicy} />
          </div>
        </div>
      </body>
    </html>
  );
}
