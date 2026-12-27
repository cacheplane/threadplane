'use client';

import {
  galleryCatalogs,
  type GalleryCatalog,
} from '../../lib/gallery-catalogs';
import { selectGalleryEntry, useGallerySelection } from './use-gallery';

export function GalleryCatalogSwitch() {
  const { catalog, name, requested, needsOptIn } = useGallerySelection('a2ui');
  function choose(next: GalleryCatalog) {
    const examples = galleryCatalogs[next];
    const target = needsOptIn && next === 'foundation' ? requested : name;
    // Basic spells CheckBox differently from Foundation's Checkbox.
    const match = examples.find(
      (entry) => entry.name.toLowerCase() === target?.toLowerCase()
    );
    selectGalleryEntry(next, match?.name ?? examples[0].name);
  }
  return (
    <div className="gallery-catalog" role="group" aria-label="A2UI catalog">
      <button
        type="button"
        aria-pressed={catalog === 'a2ui'}
        onClick={() => choose('a2ui')}
      >
        Basic
      </button>
      <button
        type="button"
        aria-pressed={catalog === 'foundation'}
        onClick={() => choose('foundation')}
      >
        Foundation <span>Experimental</span>
      </button>
    </div>
  );
}
