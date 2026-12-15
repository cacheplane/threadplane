'use client';

import type { ComponentProps } from 'react';
import Link from 'next/link';
import { Button, type ButtonProps } from '../ui/Button';
import { usePathname } from 'next/navigation';
import { preferredDocsHref } from '../../lib/framework-preference';
import { useDocsFramework } from '../../lib/use-docs-framework';

/** Neutral entry links enhance after hydration without importing article or capability inventories. */
export function FrameworkDocsLink(
  props: Omit<ComponentProps<typeof Link>, 'href'>
) {
  const framework = useDocsFramework(usePathname());
  return <Link {...props} href={preferredDocsHref(framework)} />;
}

interface Destinations {
  href: string;
  reactHref?: string;
}

/** Only pair verified destinations. Some framework guides use different slugs or anchors. */
function useDestination({ href, reactHref }: Destinations) {
  const framework = useDocsFramework(usePathname());
  return framework === 'react' && reactHref ? reactHref : href;
}

export function ExampleLink({
  href,
  reactHref,
  ...props
}: Omit<ComponentProps<typeof Link>, 'href'> & Destinations) {
  return <Link {...props} href={useDestination({ href, reactHref })} />;
}

export function ExampleButton({
  href,
  reactHref,
  ...props
}: ButtonProps & Destinations) {
  return <Button {...props} href={useDestination({ href, reactHref })} />;
}
