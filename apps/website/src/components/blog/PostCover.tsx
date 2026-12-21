import { getAllPosts, type Post } from '../../lib/blog';
import { coverFor, renderCoverSvg } from '../../lib/blog-covers';

/** The post's generated cover, drawn inline. Decorative: the title beside it carries the meaning. */
export function PostCover({ post, className }: { post: Post; className?: string }) {
  const oldestFirst = getAllPosts({ includeDrafts: true }).reverse();
  const svg = renderCoverSvg(coverFor(post, oldestFirst));
  return <span aria-hidden="true" className={className} dangerouslySetInnerHTML={{ __html: svg }} />;
}
