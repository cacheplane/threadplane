// libs/angular/chat/src/lib/styles/chat-message-versions.styles.ts
//
// The "‹ 2 of 3 ›" switcher under a user message. Its buttons share the look
// of the message action buttons; the switcher itself stays visible, since it
// tells the reader which version of the turn is on screen.
export const CHAT_MESSAGE_VERSIONS_STYLES = `
  :host {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    color: var(--tplane-chat-text-muted);
    font-size: var(--tplane-chat-font-size-sm);
  }
  .chat-message-versions__btn {
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 0;
    padding: 0;
    margin: 0;
    border-radius: var(--tplane-chat-radius-button);
    background: transparent;
    color: var(--tplane-chat-text-muted);
    cursor: pointer;
    transition: color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
  }
  .chat-message-versions__btn:hover:not(:disabled) {
    color: var(--tplane-chat-text);
    background: var(--tplane-chat-surface-alt);
  }
  .chat-message-versions__btn:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: 2px;
  }
  .chat-message-versions__btn:disabled {
    cursor: default;
    opacity: 0.4;
  }
  .chat-message-versions__btn svg {
    width: 16px;
    height: 16px;
    pointer-events: none;
  }
  .chat-message-versions__label {
    font-variant-numeric: tabular-nums;
  }
  .chat-message-versions__announcement {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
`;
