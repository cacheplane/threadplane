import { notFound } from 'next/navigation';
import { ComponentGallery } from '../../../../components/docs/ComponentGallery';
import { galleryDirectory } from '../../../../lib/docs-config';
import galleries from '../../../../lib/docs-galleries.json';
import { createPageMetadata } from '../../../../lib/site-metadata';
import { GalleryWorkspace } from '../GalleryWorkspace';

type Props = { params: Promise<{ gallery: string }> };
const libraries = Object.keys(galleries) as (keyof typeof galleries)[];

export const dynamicParams = false;

export function generateStaticParams() {
  return libraries.map((key) => ({
    gallery: galleries[key].path.slice(galleryDirectory.href.length + 1),
  }));
}

async function resolveGallery({ params }: Props) {
  const { gallery } = await params;
  const path = `${galleryDirectory.href}/${gallery}`;
  const library = libraries.find((key) => galleries[key].path === path);
  if (!library) notFound();
  return { library, title: galleries[library].title + ' component gallery' };
}

export async function generateMetadata(props: Props) {
  const { library, title } = await resolveGallery(props);
  return createPageMetadata({
    title: title + ' — Threadplane',
    description: galleries[library].description,
    pathname: galleries[library].path,
    type: 'website',
  });
}

export default async function GalleryPage(props: Props) {
  const { library, title } = await resolveGallery(props);
  return (
    <GalleryWorkspace library={library}>
      <h1 className="sr-only">{title}</h1>
      <noscript>
        <p>{galleries[library].description}</p>
        <p>Enable JavaScript to try the live examples.</p>
      </noscript>
      <ComponentGallery library={library} workspace />
    </GalleryWorkspace>
  );
}
