export const CHAT_ERROR_STYLES = `
  :host { display: block; padding: 0 var(--tplane-chat-edge-pad); }
  .chat-error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
    background: var(--tplane-chat-error-bg);
    border: 1px solid var(--tplane-chat-error-border);
    color: var(--tplane-chat-error-text);
    border-radius: var(--tplane-chat-radius-card);
    padding: 8px 12px;
    font-size: var(--tplane-chat-font-size-sm);
    line-height: var(--tplane-chat-line-height-tight);
    box-sizing: border-box;
    max-width: var(--tplane-chat-max-width);
    overflow-wrap: anywhere;
    margin: 0 auto;
  }
  .chat-error__icon { flex-shrink: 0; width: 16px; height: 16px; }
  .chat-error__msg {
    display: flex;
    align-items: center;
    gap: var(--tplane-chat-space-2);
    flex: 1 1 10rem;
    min-width: 0;
  }
  .chat-error__detail {
    flex-basis: 100%;
    margin-inline-start: calc(16px + 0.5rem);
    opacity: 0.85;
  }
  button {
    max-width: 100%;
    min-height: 24px;
    background: transparent;
    color: inherit;
    border: 1px solid var(--tplane-chat-error-border);
    border-radius: var(--tplane-chat-radius-button);
    padding: 0 var(--tplane-chat-space-3);
    font: inherit;
    cursor: pointer;
    transition: background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
    overflow-wrap: anywhere;
  }
  @media (pointer: coarse) {
    button { min-height: 44px; }
  }
  button:hover {
    background: var(--tplane-chat-error-border);
  }
  button:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: 2px;
  }
  @media (forced-colors: active) {
    .chat-error { border-color: CanvasText; }
  }
`;
