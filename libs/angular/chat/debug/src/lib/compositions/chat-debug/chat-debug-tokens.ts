/** Set defaults once on the public host so nested inspectors inherit app overrides. */
export const CHAT_DEBUG_TOKENS = `
@layer tplane-chat {
  :host {
    --tplane-chat-debug-bg: var(--tplane-chat-surface, light-dark(#fff, #1c1c1c));
    --tplane-chat-debug-bg-deep: var(--tplane-chat-bg, light-dark(#fafafa, #111));
    --tplane-chat-debug-surface: var(--tplane-chat-surface-alt, light-dark(#f5f5f5, #2c2c2c));
    --tplane-chat-debug-border: var(--tplane-chat-separator, light-dark(#e5e5e5, #2d2d2d));
    --tplane-chat-debug-border-strong: var(--tplane-chat-text-muted, GrayText);
    --tplane-chat-debug-text: var(--tplane-chat-text, CanvasText);
    --tplane-chat-debug-text-muted: var(--tplane-chat-text-muted, GrayText);
    --tplane-chat-debug-text-subtle: var(--tplane-chat-debug-text-muted);
    --tplane-chat-debug-accent: var(--tplane-chat-primary, Highlight);
    --tplane-chat-debug-success: var(--tplane-chat-success, light-dark(#15803d, #4ade80));
    --tplane-chat-debug-shadow-panel: var(--tplane-chat-elevation-float, 0 4px 24px #0002);
    --tplane-chat-debug-shadow-pill: var(--tplane-chat-elevation-float, 0 4px 12px #0002);
    --tplane-chat-debug-radius-panel: var(--tplane-chat-radius-menu, 12px);
    --tplane-chat-debug-radius-input: var(--tplane-chat-radius-button, 8px);
    --tplane-chat-debug-radius-pill: var(--tplane-chat-radius-launcher, 999px);
    --tplane-chat-debug-font-mono: var(--tplane-chat-font-mono, ui-monospace, monospace);
    --tplane-chat-debug-font-sans: var(--tplane-chat-font-family, system-ui, sans-serif);
    font-family: var(--tplane-chat-debug-font-sans);
    color: var(--tplane-chat-debug-text);
  }
}
`;
