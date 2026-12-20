import {
  a2uiBasicCatalog,
  a2uiRenderer,
  a2uiRendererCapabilities,
} from '@threadplane/angular/a2ui';

// Load the same Basic configuration for the selected mode and its session.
export const catalog = a2uiBasicCatalog();
export const renderer = a2uiRenderer({ catalog });
export const capabilities = a2uiRendererCapabilities();
