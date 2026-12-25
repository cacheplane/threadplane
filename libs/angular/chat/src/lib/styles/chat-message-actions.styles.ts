// libs/angular/chat/src/lib/styles/chat-message-actions.styles.ts
//
// Action-button row underneath assistant messages, and the Edit row under
// user messages. Standalone rows are always visible. Inside chat-message
// reveal on hover/focus, or immediately on narrow or touch devices.
export const CHAT_MESSAGE_ACTIONS_STYLES = `
  :host {
    display: flex;
    gap: 0.5rem;
    transition: opacity var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
  }
  :host-context(chat-message) {
    padding: 16px 0 12px 0;
    opacity: 0;
    pointer-events: none;
  }
  /* Earlier answers keep a compact row. It stays in the layout so revealing
     it on hover moves nothing, but only the latest answer gets the full
     breathing room; otherwise every past turn carried a 52px blank band. */
  :host-context(chat-message[data-role="assistant"]:not([data-current="true"])) {
    padding: 4px 0 0 0;
  }
  /* Under a user message the row holds Edit alone, beside any version switcher. */
  :host-context(chat-message[data-role="user"]) {
    padding: 4px 0 0 0;
  }
  :host-context(chat-message[data-role="user"]:hover),
  :host-context(chat-message[data-role="user"]:focus-within),
  :host-context(chat-message[data-role="assistant"]:hover),
  :host-context(chat-message[data-role="assistant"]:focus-within),
  :host-context(chat-message[data-role="assistant"][data-current="true"]) {
    opacity: 1;
    pointer-events: auto;
  }
  :host-context(chat-message[data-streaming="true"]) {
    /* Hide while the message is actively streaming. */
    opacity: 0 !important;
    pointer-events: none !important;
    visibility: hidden;
  }
  /* Touch-first devices of any width have no hover to reveal the row. */
  @media (max-width: 768px), (hover: none) {
    :host-context(chat-message[data-role="assistant"]),
    :host-context(chat-message[data-role="user"]) {
      opacity: 1;
      pointer-events: auto;
    }
  }
  .chat-message-actions__btn {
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
    transition: color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), transform var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease), background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
  }
  .chat-message-actions__btn:hover {
    color: var(--tplane-chat-text);
    transform: scale(1.05);
    background: var(--tplane-chat-surface-alt);
  }
  .chat-message-actions__btn:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: 2px;
  }
  .chat-message-actions__btn.is-active {
    color: var(--tplane-chat-text);
    background: var(--tplane-chat-surface-alt);
  }
  .chat-message-actions__btn svg {
    width: 16px;
    height: 16px;
    pointer-events: none;
  }
  .chat-message-actions__check {
    font-size: 14px;
    font-weight: 700;
    line-height: 1;
    color: var(--tplane-chat-success);
  }
`;
