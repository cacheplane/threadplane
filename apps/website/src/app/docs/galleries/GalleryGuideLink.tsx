'use client';

import Link from 'next/link';
import { AngularMark, ReactMark } from '../../../components/ui/FrameworkMarks';
import { useDocsFramework } from '../../../lib/use-docs-framework';

export function GalleryGuideLink({ library }: { library: string }) {
  const framework = useDocsFramework();
  const angular = framework === 'angular';
  return (
    <Link href={`/docs/${framework}/${library}/guides/component-gallery`}>
      {angular ? <AngularMark /> : <ReactMark />}
      {angular ? 'Angular guide' : 'React guide'}
    </Link>
  );
}
