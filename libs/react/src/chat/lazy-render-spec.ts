import { lazy } from 'react';

// Only browser chat defers the renderers. Server renderToString stays synchronous.
export const SpecSurface = lazy(async () => {
  const { SpecSurface } = await import('./spec-surface.js');
  return { default: SpecSurface };
});
export { AnswerUiMessageBlock } from './lazy-answer-ui-block.js';
