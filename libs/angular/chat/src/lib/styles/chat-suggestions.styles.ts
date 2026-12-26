export const CHAT_SUGGESTIONS_STYLES = `
  :host { display: block; }
  .chat-suggestions { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
  .chat-suggestion {
    min-width: 0;
    max-width: 100%;
    min-height: 24px;
    padding: 6px 10px;
    font-family: inherit;
    font-size: var(--tplane-chat-font-size-xs);
    border-radius: var(--tplane-chat-radius-bubble);
    border: 1px solid var(--tplane-chat-muted);
    background: var(--tplane-chat-surface);
    color: var(--tplane-chat-text);
    text-align: start;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    cursor: pointer;
    transition: border-color var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
  }
  .chat-suggestion:enabled:hover { border-color: var(--tplane-chat-primary); }
  .chat-suggestion:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: 3px;
  }
  @media (pointer: coarse) {
    .chat-suggestion { min-height: 44px; min-width: 44px; }
  }
  .chat-suggestion:disabled { cursor: wait; opacity: 0.6; }
`;
