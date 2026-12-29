'use client';

import Script from 'next/script';
import { createElement, useEffect, useRef, useState } from 'react';
import { frameworkPreference } from '../../../lib/framework-preference';
import { useDocsFramework } from '../../../lib/use-docs-framework';
import type { LibraryId } from './marks';

const assets = {
  a2ui: { bundle: 'a2ui', styles: ['catalog'] },
  'answer-ui': { bundle: 'chat', styles: [] },
  render: { bundle: 'render', styles: ['render', 'home-examples'] },
};

export function HomeExamples({ id, name }: { id: LibraryId; name: string }) {
  const framework = useDocsFramework();
  const ref = useRef<HTMLElement>(null);
  const [nearby, setNearby] = useState(false);
  const [failed, setFailed] = useState(false);
  const { bundle, styles } = assets[id];
  const path = '/' + bundle + '-gallery/';

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const change = (event: Event) => {
      const { detail } = event as CustomEvent<unknown>;
      if (detail === 'angular' || detail === 'react')
        frameworkPreference.setPreference(detail);
    };
    element.addEventListener('framework', change);
    // Start the SDK as the reader approaches the examples. A hash link can
    // also land directly here, skipping every preceding gallery.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearby(true);
          observer.disconnect();
        }
      },
      { rootMargin: '800px 0px' }
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      element.removeEventListener('framework', change);
    };
  }, []);

  return (
    <>
      {nearby && (
        <>
          {styles.map((style) => (
            <link
              key={style}
              rel="stylesheet"
              href={path + style + '.css'}
              precedence="library"
            />
          ))}
          <Script
            type="module"
            src={path + 'home.js'}
            onError={() => setFailed(true)}
          />
        </>
      )}
      {failed ? (
        <p role="status">
          Couldn’t load the examples. <a href={'/' + id}>Open {name}</a>
        </p>
      ) : (
        createElement('tp-home-' + id, {
          ref,
          'data-name': name,
          'data-framework': framework,
          className: 'home-examples',
        })
      )}
    </>
  );
}
