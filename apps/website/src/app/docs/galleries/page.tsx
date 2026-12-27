import { ArrowUp, ArrowRight, Blocks } from 'lucide-react';
import Link from 'next/link';
import { Container } from '../../../components/ui/Container';
import { GalleryGuideLink } from './GalleryGuideLink';
import galleries from '../../../lib/docs-galleries.json';
import { galleryDirectory } from '../../../lib/docs-config';
import { createPageMetadata } from '../../../lib/site-metadata';
import { GalleryWorkspace } from './GalleryWorkspace';
import '../../../styles/docs-entry.css';
import styles from './page.module.css';

const { href: pathname, title, description } = galleryDirectory;

export const metadata = createPageMetadata({
  title: title + ' — Threadplane',
  description,
  pathname,
  type: 'website',
});

// Keep the directory lightweight. Only the full galleries load the SDKs.
function Preview({ library }: { library: string }) {
  if (library === 'chat') {
    return (
      <div className={styles.conversation}>
        <span>Where should I start in Lisbon?</span>
        <div>
          <img src="/brand/mark.svg" alt="" width="24" height="24" />
          <span>
            Start in <strong>Alfama</strong>. Walk down to the river, then take
            a break at Praça do Comércio.
          </span>
        </div>
        <div className={styles.composer}>
          Type a message
          <ArrowUp size={26} />
        </div>
      </div>
    );
  }
  if (library === 'a2ui') {
    return (
      <div className={styles.stay}>
        <img src="/media/docs/lisbon.webp" alt="" />
        <div>
          <strong>Lisbon, Portugal</strong>
          <span>€180 / night</span>
        </div>
      </div>
    );
  }
  if (library === 'render') {
    return (
      <div className={styles.chart}>
        <div>
          <strong>Daily spending</strong>
          <span>Thu · €124</span>
        </div>
        <svg viewBox="0 0 244 108" width="100%">
          {[65, 90, 48, 124, 76, 104, 58].map((amount, index) => (
            <rect
              key={index}
              x={index * 36}
              y={108 - amount * 0.85}
              width="28"
              height={amount * 0.85}
              rx="5"
              fill={index === 3 ? 'var(--color-signal)' : 'currentColor'}
            />
          ))}
        </svg>
      </div>
    );
  }
  return <Blocks size={48} />;
}

function GalleryDirectory() {
  return (
    <div className="docs-workspace-article docs-index-body docs-entry-page">
      <Container>
        <header className={styles.intro}>
          <h1>{title}</h1>
          <p>{description}</p>
        </header>
        <div className={styles.grid}>
          {Object.entries(galleries).map(([library, gallery]) => (
            <article
              key={library}
              className={styles.card}
              aria-labelledby={library}
            >
              <Link
                className={styles.open}
                href={gallery.path}
                aria-label={`Open ${gallery.title} gallery`}
              >
                <div
                  className={styles.preview}
                  data-library={library}
                  aria-hidden="true"
                >
                  <Preview library={library} />
                </div>
                <div className={styles.heading}>
                  <h2 id={library}>{gallery.title}</h2>
                  <span>
                    {gallery.count} {gallery.catalog} components
                  </span>
                  <ArrowRight size={22} aria-hidden="true" />
                </div>
              </Link>
              <p>{gallery.description}</p>
              <div className={styles.featured}>
                {gallery.featured.map((name) => (
                  <Link
                    key={name}
                    href={`${gallery.path}#${
                      gallery.catalog && gallery.catalog + '/'
                    }${name}`}
                  >
                    {name}
                  </Link>
                ))}
              </div>
              <footer>
                <GalleryGuideLink library={library} />
              </footer>
            </article>
          ))}
        </div>
      </Container>
    </div>
  );
}

export default function GalleriesPage() {
  return (
    <GalleryWorkspace>
      <GalleryDirectory />
    </GalleryWorkspace>
  );
}
