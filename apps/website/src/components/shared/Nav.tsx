'use client';
import { useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogoMark } from '../ui/LogoMark';
import { NavDesktop } from './NavDesktop';
import { NavMobile } from './NavMobile';

export function Nav({ githubStars = null }: { githubStars?: number | null }) {
  const starCount = githubStars?.toLocaleString('en-US') ?? null;
  const pathname = usePathname();
  const isDocsPage = pathname.startsWith('/docs');
  const navRef = useRef<HTMLElement>(null);

  return (
    <nav
      ref={navRef}
      aria-label="Main"
      className="fixed top-0 left-0 right-0 z-50 nav-bar"
      data-site-navigation=""
      data-route={isDocsPage ? 'docs' : 'marketing'}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between px-6 py-4 md:px-8 md:py-5">
        <Link href="/" className="nav-logo-link">
          <LogoMark size="md" />
        </Link>

        {/* Desktop links */}
        <NavDesktop starCount={starCount} />

        <NavMobile
          starCount={starCount}
          isDocsPage={isDocsPage}
          navRef={navRef}
        />

        {/* Portal target for the docs workspace menu button on phones. Always
            present on docs routes so server and client markup agree; empty
            (and zero-width) until a workspace page fills it. */}
        {isDocsPage ? <div data-workspace-navigation-slot="" /> : null}
      </div>
    </nav>
  );
}
