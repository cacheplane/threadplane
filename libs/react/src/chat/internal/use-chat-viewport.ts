import type { RefObject } from 'react';
import { useIsomorphicLayoutEffect } from './isomorphic-layout-effect.js';

/** Keep fixed controls above the keyboard without fighting pinch zoom. */
export function useChatViewport(root: RefObject<HTMLElement | null>, enabled = true) {
  useIsomorphicLayoutEffect(() => {
    if (!enabled) return;
    const element = root.current;
    const viewport = element?.ownerDocument.defaultView?.visualViewport;
    if (!element || !viewport) return;
    const update = () => {
      if (viewport.scale !== 1) return;
      element.style.setProperty(
        '--tp-chat-viewport-height',
        `${viewport.height}px`
      );
      element.style.setProperty(
        '--tp-chat-viewport-top',
        `${viewport.offsetTop}px`
      );
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, [root, enabled]);
}
