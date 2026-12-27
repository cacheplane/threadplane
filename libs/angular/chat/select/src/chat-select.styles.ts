// libs/angular/chat/select/src/chat-select.styles.ts
export const CHAT_SELECT_STYLES = `
  :host {
    display: inline-block;
    position: relative;
    min-width: 0;
    max-width: 100%;
  }
  .chat-select__label {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .chat-select__trigger {
    box-sizing: border-box;
    max-width: 100%;
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: var(--tplane-chat-radius-launcher);
    background: transparent;
    color: var(--tplane-chat-text-muted);
    font: inherit;
    font-size: var(--tplane-chat-font-size-sm);
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
    transition: background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
  }
  .chat-select__trigger:hover:not(:disabled),
  .chat-select__trigger.is-open {
    color: var(--tplane-chat-text);
  }
  .chat-select__trigger:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: 2px;
  }
  .chat-select__trigger:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .chat-select__chevron {
    width: 12px;
    height: 12px;
    transition: transform var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
    flex: none;
  }
  .chat-select__trigger.is-open .chat-select__chevron {
    transform: rotate(180deg);
  }
  /* The menu is rendered inside the chat connected-overlay pane (a body-level
     portal), so it no longer positions itself — the overlay primitive places
     the pane. It keeps only its own box styling here. Min/max width can be
     overridden per consumer via the overlay panelClass (see chat-select
     panelClass input). */
  .chat-select__menu {
    min-width: min(180px, var(--chat-overlay-width));
    max-width: min(28rem, var(--chat-overlay-width));
    max-height: min(320px, var(--chat-overlay-height));
    overscroll-behavior: contain;
    overflow-y: auto;
    background: var(--tplane-chat-surface);
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-menu);
    box-shadow: var(--tplane-chat-elevation-float);
    padding: 4px;
    box-sizing: border-box;
  }
  .chat-select__option {
    display: grid;
    grid-template-columns: 1em minmax(0, 1fr);
    align-content: center;
    align-items: center;
    gap: 2px 8px;
    min-height: 44px;
    overflow-wrap: anywhere;
    width: 100%;
    text-align: start;
    border: 0;
    background: transparent;
    padding: 8px 10px;
    border-radius: var(--tplane-chat-radius-button);
    color: var(--tplane-chat-text);
    font: inherit;
    font-size: var(--tplane-chat-font-size-sm);
    cursor: pointer;
  }
  .chat-select__option-desc {
    grid-column: 2;
    font-size: var(--tplane-chat-font-size-xs);
    color: var(--tplane-chat-text-muted);
    line-height: 1.3;
    white-space: normal;
  }
  .chat-select__option:hover:not(:disabled) {
    background: var(--tplane-chat-surface-alt);
  }
  .chat-select__option:focus-visible {
    background: var(--tplane-chat-surface-alt);
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: -2px;
  }
  .chat-select__option.is-active {
    background: var(--tplane-chat-surface-alt);
    font-weight: 500;
  }
  .chat-select__option:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  @media (prefers-reduced-motion: reduce) {
    .chat-select__trigger, .chat-select__chevron { transition: none; }
  }
`;
