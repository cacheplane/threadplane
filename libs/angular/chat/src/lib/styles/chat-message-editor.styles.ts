// libs/angular/chat/src/lib/styles/chat-message-editor.styles.ts
//
// The inline editor that takes a user message's place while it is edited: a
// textarea, an optional one-line notice, and Cancel and Send.
export const CHAT_MESSAGE_EDITOR_STYLES = `
  :host {
    display: block;
    margin-top: 0.5rem;
    margin-inline-start: auto;
    width: 80%;
  }
  .chat-message-editor__field {
    display: block;
    box-sizing: border-box;
    width: 100%;
    min-height: 4.5em;
    padding: 8px 12px;
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-bubble);
    background: var(--tplane-chat-surface);
    color: var(--tplane-chat-text);
    font: inherit;
    font-size: var(--tplane-chat-font-size);
    line-height: var(--tplane-chat-line-height);
    resize: vertical;
    field-sizing: content;
  }
  .chat-message-editor__field:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: 2px;
  }
  .chat-message-editor__notice {
    margin: 6px 0 0;
    font-size: var(--tplane-chat-font-size-sm);
    color: var(--tplane-chat-text-muted);
  }
  .chat-message-editor__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 8px;
  }
  .chat-message-editor__btn {
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-button);
    padding: 4px 12px;
    background: transparent;
    color: var(--tplane-chat-text);
    font: inherit;
    font-size: var(--tplane-chat-font-size-sm);
    cursor: pointer;
    transition: background var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
  }
  .chat-message-editor__btn:hover:not(:disabled) {
    background: var(--tplane-chat-surface-alt);
  }
  .chat-message-editor__btn:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: 2px;
  }
  .chat-message-editor__btn--send {
    border-color: var(--tplane-chat-primary);
    background: var(--tplane-chat-primary);
    color: var(--tplane-chat-on-primary);
  }
  .chat-message-editor__btn--send:hover:not(:disabled) {
    background: var(--tplane-chat-primary);
    opacity: 0.9;
  }
  .chat-message-editor__btn:disabled {
    cursor: default;
    opacity: 0.4;
  }
`;
