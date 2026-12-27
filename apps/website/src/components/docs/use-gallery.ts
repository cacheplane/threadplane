'use client';

import { useSyncExternalStore } from 'react';
import {
  galleryCatalogs,
  galleryHref,
  type GalleryCatalog,
  type GalleryLibrary,
} from '../../lib/gallery-catalogs';

const changed = 'gallery-selection';
function subscribe(listener: () => void) {
  const events = ['hashchange', 'popstate', changed];
  for (const event of events) window.addEventListener(event, listener);
  return () => {
    for (const event of events) window.removeEventListener(event, listener);
  };
}

// An experimental deep link can name a component, but only a deliberate
// catalog choice in this history entry may load its JS and stylesheet.
const currentHash = () => location.hash;
const serverHash = () => '';
const optedIn = () => history.state?.galleryFoundation === true;
const serverOptIn = () => false;

export function currentGalleryCatalog(library: GalleryLibrary): GalleryCatalog {
  return library === 'a2ui' &&
    optedIn() &&
    currentHash().startsWith('#Foundation/')
    ? 'foundation'
    : library;
}

export function useGallerySelection(library: GalleryLibrary) {
  const hash = useSyncExternalStore(subscribe, currentHash, serverHash);
  const optIn = useSyncExternalStore(subscribe, optedIn, serverOptIn);
  const foundation = library === 'a2ui' && hash.startsWith('#Foundation/');
  const catalog: GalleryCatalog = foundation && optIn ? 'foundation' : library;
  const requested = library === 'a2ui' ? hash.split('/')[1] : hash.slice(1);
  const entries = galleryCatalogs[catalog];
  const name =
    entries.find((entry) => entry.name === requested)?.name ?? entries[0].name;
  return { catalog, name, needsOptIn: foundation && !optIn, requested };
}

export function selectGalleryEntry(catalog: GalleryCatalog, name: string) {
  const href = galleryHref(catalog, name);
  const state = { galleryFoundation: catalog === 'foundation' };
  if (location.pathname + location.search + location.hash === href) {
    if (!state.galleryFoundation || history.state?.galleryFoundation) return;
    history.replaceState(state, '', href);
  } else {
    history.pushState(state, '', href);
  }
  window.dispatchEvent(new Event(changed));
}

export function goToGalleryComponent(library: GalleryLibrary, name: string) {
  selectGalleryEntry(currentGalleryCatalog(library), name);
}
