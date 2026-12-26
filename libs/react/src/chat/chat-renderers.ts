'use client';
// `#chat-renderer` outside browsers: every renderer is there at once, so a
// server renders in one pass. Browsers get lazy-render-spec.ts instead.
import { createElement, Suspense, type ComponentProps } from 'react';
import { AnswerUiMessageBlock as Block } from './answer-ui-block.js';
export { SpecSurface } from './spec-surface.js';

// Nothing suspends here. The browser has a boundary in this place, and React
// hydrates markup only where the server had one too.
export function AnswerUiMessageBlock(props: ComponentProps<typeof Block>) {
  return createElement(Suspense, null, createElement(Block, props));
}
