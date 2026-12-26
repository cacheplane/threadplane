// libs/angular/chat/overlay/src/overlay-container.ts

const CONTAINER_CLASS = 'chat-overlay-container';
const STYLE_ID = 'chat-overlay-structure';

// Structural CSS, injected once into <head> (same pattern as ROOT_TOKEN_STYLES
// in chat-tokens.ts) so consumers need not import any stylesheet.
// Pure, so a bundler drops it when unused: an interpolated template literal
// alone counts as a side effect (it converts its parts to strings).
const STRUCTURE_CSS = /* @__PURE__ */ (() =>
  `
.${CONTAINER_CLASS} {
  position: fixed;
  inset: 0;
  /* The fixed container creates a stacking context. Raise the container
     itself above the drawer (1001) and below modal scrims (1100). */
  z-index: var(--tplane-chat-z-overlay-container, 1060);
  pointer-events: none;
}
.chat-overlay-pane {
  position: absolute;
  width: max-content;
  font-family: var(--tplane-chat-font-family);
  color: var(--tplane-chat-text);
  pointer-events: auto;
}
`)();

/**
 * A modal makes everything outside its subtree inert, including body portals.
 * `nonce` is Angular's `CSP_NONCE`, for the structural CSS.
 */
export function getOverlayContainer(
  doc: Document,
  origin?: HTMLElement,
  nonce?: string | null,
): HTMLElement {
  const parent = origin?.closest('dialog[open]') ?? doc.body;
  const existing = parent.querySelector<HTMLElement>(':scope > .' + CONTAINER_CLASS);
  if (existing) return existing;

  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    if (nonce) style.setAttribute('nonce', nonce);
    style.textContent = STRUCTURE_CSS;
    doc.head.appendChild(style);
  }

  const container = doc.createElement('div');
  container.className = CONTAINER_CLASS;
  parent.appendChild(container);
  return container;
}
