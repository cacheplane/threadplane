import { a2uiBasicCatalog, a2uiRenderer } from '@threadplane/angular/a2ui';

// Load the same Basic configuration for the selected mode and its session.
export const catalog = a2uiBasicCatalog();
export const renderer = a2uiRenderer({ catalog });
