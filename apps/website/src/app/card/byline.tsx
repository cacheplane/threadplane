import { CARD } from './tokens';

/**
 * The byline row of a blog post's share card: the author's round photo, when
 * there is one, then "Name · date". Satori needs `display: flex` on every div
 * with more than one child, and one text node per string.
 */
export function CardByline({ name, date, photo }: { name: string; date: string; photo: string | null }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 24, color: CARD.inkMuted }}>
      {photo ? <img src={photo} width={56} height={56} alt="" style={{ borderRadius: 28 }} /> : null}
      <div style={{ display: 'flex' }}>{`${name} · ${date}`}</div>
    </div>
  );
}
