// libs/angular/chat/src/lib/styles/chat-trace.styles.ts
export const CHAT_TRACE_STYLES = `
  :host { display: block; font-size: var(--tplane-chat-font-size-sm); }
  .chat-trace__header {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    cursor: pointer;
    user-select: none;
    color: var(--tplane-chat-text-muted);
    background: transparent;
    border: 0;
    padding: 0;
    width: 100%;
    min-height: 24px;
    text-align: left;
    font: inherit;
  }
  .chat-trace__header:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: 2px;
    border-radius: var(--tplane-chat-radius-sm);
  }
  .chat-trace__chevron {
    width: 12px;
    height: 12px;
    transition: transform var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
    flex-shrink: 0;
  }
  :host([data-expanded="true"]) .chat-trace__chevron { transform: rotate(90deg); }
  .chat-trace__label { display: flex; align-items: center; gap: 0.5rem; flex: 1; min-width: 0; }
  :host(:not(.subagent)[data-state="running"]) .chat-trace__label { animation: tplane-chat-pulse 1.5s ease-in-out infinite; }
  :host([data-state="error"]) .chat-trace__label { color: var(--tplane-chat-error-text); }
  .chat-trace__content {
    padding-left: 1rem;
    padding-top: 0.375rem;
    margin-left: 0.375rem;
    border-left: 1px solid var(--tplane-chat-separator);
    max-height: 250px;
    overflow: auto;
  }
  :host(.subagent) {
    background: var(--tplane-chat-surface);
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-bubble);
  }
  :host(.subagent) .chat-trace__header {
    min-height: 44px;
    padding: 14px 16px;
    gap: 12px;
    text-align: start;
    border-radius: var(--tplane-chat-radius-bubble);
  }
  :host(.subagent) .chat-trace__header:hover { background: var(--tplane-chat-surface-alt); }
  :host(.subagent) .chat-trace__chevron { order: 1; }
  :host(.subagent) .chat-trace__content {
    margin: 0 16px;
    padding: 10px 0;
    border: 0;
    border-top: 1px solid var(--tplane-chat-separator);
    color: var(--tplane-chat-text);
    overflow-wrap: anywhere;
    max-height: none;
    overflow: visible;
  }
  @media (prefers-reduced-motion: reduce) {
    .chat-trace__chevron { transition: none; }
  }
`;
