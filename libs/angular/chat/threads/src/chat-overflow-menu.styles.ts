// libs/angular/chat/threads/src/chat-overflow-menu.styles.ts
export const CHAT_OVERFLOW_MENU_STYLES = `
  :host { display: contents; }
  .chat-overflow-menu__scrim {
    position: fixed;
    inset: 0;
    background: transparent;
    z-index: var(--tplane-chat-z-menu-scrim, 59);
    border: 0;
    padding: 0;
    cursor: default;
  }
  .chat-overflow-menu {
    position: relative;
    z-index: var(--tplane-chat-z-menu, 60);
    box-sizing: border-box;
    min-width: min(160px, var(--chat-overlay-width));
    max-width: var(--chat-overlay-width);
    max-height: var(--chat-overlay-height);
    overflow: auto;
    overflow-wrap: anywhere;
    overscroll-behavior: contain;
    padding: 4px;
    margin: 0;
    list-style: none;
    background: var(--tplane-chat-bg);
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-menu);
    box-shadow: var(--tplane-chat-elevation-float);
  }
  .chat-overflow-menu__item {
    display: flex;
    align-items: center;
    min-height: 44px;
    box-sizing: border-box;
    padding: 8px 12px;
    border-radius: var(--tplane-chat-radius-button);
    color: var(--tplane-chat-text);
    font-size: var(--tplane-chat-font-size-sm);
    cursor: pointer;
    user-select: none;
  }
  .chat-overflow-menu__item:hover {
    background: var(--tplane-chat-surface-alt);
  }
  .chat-overflow-menu__item:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: -2px;
  }
  .chat-overflow-menu__item--destructive {
    color: var(--tplane-chat-error-text);
  }
  .chat-overflow-menu__item--disabled {
    color: var(--tplane-chat-text-muted);
    cursor: not-allowed;
    pointer-events: none;
  }
`;
