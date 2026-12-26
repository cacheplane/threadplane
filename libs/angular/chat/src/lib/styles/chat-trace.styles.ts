export const CHAT_TRACE_STYLES = `
  :host { display: block; font-size: var(--tplane-chat-font-size-sm); }
  .chat-trace__label { display: flex; align-items: center; gap: 7px; min-width: 0; }
  :host([data-state="error"]) .chat-trace__label { color: var(--tplane-chat-error-text); }
  .chat-trace__content {
    padding-inline-start: 14px;
    padding-block-start: 6px;
    margin-inline-start: 15px;
    border-inline-start: 2px solid var(--tplane-chat-separator);
    overflow-wrap: anywhere;
    max-height: 250px;
    overflow: auto;
  }
  .chat-trace__content:has(> chat-tool-activity, > .tp-raw) {
    max-height: none;
    overflow: visible;
    padding: 0;
    border: 0;
  }
  .chat-trace__content:has(> chat-tool-activity) {
    padding: 4px 0 0;
    margin: 0;
  }
  :host(.subagent) .chat-trace__label { flex: 1; }
  .chat-trace__header:has(+ .chat-trace__content > chat-tool-activity [data-phase=running]) .tp-activity-dot,
  :host(.subagent) .tp-activity-dot { display: none; }
  :host(.subagent) {
    background: var(--tplane-chat-surface);
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-bubble);
  }
  :host(.subagent) .chat-trace__header {
    width: 100%;
    background: transparent;
    font: inherit;
    border: 0;
    min-height: 44px;
    padding: 14px 16px;
    gap: 12px;
    text-align: start;
    border-radius: var(--tplane-chat-radius-bubble);
  }
  :host(.subagent) .chat-trace__header:hover { background: var(--tplane-chat-surface-alt); }
  :host(.subagent) .chat-trace__chevron { order: 1; }
  :host(.subagent) .chat-trace__content {
    max-height: none;
    overflow: visible;
    margin: 0 16px;
    padding: 10px 0;
    border: 0;
    border-top: 1px solid var(--tplane-chat-separator);
    color: var(--tplane-chat-text);
    overflow-wrap: anywhere;
  }
`;
