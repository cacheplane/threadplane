import { describe, it, expect, afterEach } from 'vitest';
import { getOverlayContainer } from './overlay-container';

afterEach(() => {
  document.querySelector('.chat-overlay-container')?.remove();
  document.getElementById('chat-overlay-structure')?.remove();
});

describe('getOverlayContainer', () => {
  it('layers menus above the drawer while keeping dialog overlays inside their own dialog', () => {
    const page = getOverlayContainer(document);
    const dialog = document.createElement('dialog');
    dialog.open = true;
    const origin = document.createElement('button');
    dialog.append(origin);
    document.body.append(dialog);
    try {
      const nested = getOverlayContainer(document, origin);
      expect(nested.parentElement).toBe(dialog);
      expect(nested).not.toBe(page);
      expect(document.getElementById('chat-overlay-structure')!.textContent).toContain(
        'z-index: var(--tplane-chat-z-overlay-container, 1060)'
      );
    } finally {
      dialog.remove();
    }
  });

  it('creates a single body-level container and injects structural CSS once', () => {
    const a = getOverlayContainer(document);
    const b = getOverlayContainer(document);
    expect(a).toBe(b); // singleton
    expect(a.parentElement).toBe(document.body);
    expect(document.querySelectorAll('.chat-overlay-container').length).toBe(1);
    expect(document.querySelectorAll('#chat-overlay-structure').length).toBe(1);
    expect(document.getElementById('chat-overlay-structure')!.textContent).toContain('position: fixed');
  });
});
