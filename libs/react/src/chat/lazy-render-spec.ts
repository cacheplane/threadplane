import { lazy } from 'react';

// Only browser chat defers the renderer. Server renderToString stays synchronous.
export const RenderSpec = lazy(async () => {
  const { RenderSpec } = await import('../render/render-spec.js');
  return { default: RenderSpec };
});
