export const CHAT_REASONING_STYLES = `
  :host { display: block; margin-block-end: 8px; }
  :host([data-has-content="false"]) { display: none; }
  .chat-reasoning__body {
    margin-block-start: 8px;
    margin-inline-start: 15px;
    padding-inline-start: 14px;
    border-inline-start: 2px solid var(--tplane-chat-separator);
    color: var(--tplane-chat-text-muted);
  }
  .chat-reasoning__body chat-streaming-md {
    color: inherit;
    font-size: var(--tplane-chat-font-size-sm);
  }
`;
