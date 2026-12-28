import galleries from '../../../../../lib/docs-galleries.json';
import {
  galleryGroups,
  galleryHref,
  type GalleryLibrary,
} from '../../../../../lib/gallery-catalogs';
import { getCanonicalUrl } from '../../../../../lib/site-metadata';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ gallery: string }> }
) {
  const { gallery } = await params;
  const key = (Object.keys(galleries) as GalleryLibrary[]).find(
    (k) => galleries[k].path === '/docs/galleries/' + gallery
  );
  if (!key) return new Response('Not found', { status: 404 });
  const { title, description, path } = galleries[key];
  const lines = [
    '# ' + title + ' component gallery',
    description,
    '[Open the gallery](' + getCanonicalUrl(path) + ')',
  ];
  for (const catalog of key === 'a2ui'
    ? (['a2ui', 'foundation'] as const)
    : [key]) {
    if (key === 'a2ui')
      lines.push(
        catalog === 'foundation' ? '## Foundation (experimental)' : '## Basic'
      );
    for (const [group, names] of Object.entries(galleryGroups[catalog])) {
      lines.push(
        '### ' + group,
        names
          .map(
            (name: string) =>
              '- [' +
              name +
              '](' +
              getCanonicalUrl(galleryHref(catalog, name)) +
              ')'
          )
          .join('\n')
      );
    }
  }
  return new Response(lines.join('\n\n'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
}
