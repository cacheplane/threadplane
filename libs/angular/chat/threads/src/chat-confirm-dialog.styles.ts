// libs/angular/chat/threads/src/chat-confirm-dialog.styles.ts
export const CHAT_CONFIRM_DIALOG_STYLES = `
  :host { display: contents; }
  .chat-confirm-dialog::backdrop {
    background: var(--tplane-chat-scrim);
  }
  .chat-confirm-dialog {
    box-sizing: border-box;
    margin: auto;
    padding: 0;
    width: min(420px, calc(100vw - 32px));
    max-width: calc(100vw - 32px);
    max-height: calc(100dvh - 32px);
    overflow: auto;
    overflow-wrap: anywhere;
    overscroll-behavior: contain;
    background: var(--tplane-chat-surface);
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-sheet);
    box-shadow: var(--tplane-chat-elevation-float);
  }
  .chat-confirm-dialog__panel { padding: 20px; }
  .chat-confirm-dialog__title {
    margin: 0 0 8px 0;
    color: var(--tplane-chat-text);
    font-size: 1.125rem;
    font-weight: 600;
    line-height: var(--tplane-chat-line-height-tight);
  }
  .chat-confirm-dialog__body {
    margin: 0 0 16px 0;
    color: var(--tplane-chat-text-muted);
    font-size: var(--tplane-chat-font-size-sm);
    line-height: var(--tplane-chat-line-height-tight);
    white-space: pre-wrap;
  }
  .chat-confirm-dialog__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
  .chat-confirm-dialog__cancel,
  .chat-confirm-dialog__confirm {
    min-width: 44px;
    min-height: 44px;
    max-width: 100%;
    overflow-wrap: anywhere;
    padding: 8px 16px;
    border-radius: var(--tplane-chat-radius-button);
    font: inherit;
    font-size: var(--tplane-chat-font-size-sm);
    line-height: var(--tplane-chat-line-height-tight);
    cursor: pointer;
    border: 1px solid var(--tplane-chat-separator);
    background: transparent;
    color: var(--tplane-chat-text);
  }
  .chat-confirm-dialog__cancel:hover { background: var(--tplane-chat-surface-alt); }
  .chat-confirm-dialog__confirm {
    background: var(--tplane-chat-primary);
    color: var(--tplane-chat-on-primary);
    border-color: transparent;
  }
  .chat-confirm-dialog__confirm--destructive {
    background: var(--tplane-chat-destructive);
    color: var(--tplane-chat-on-destructive);
    border-color: transparent;
  }
  .chat-confirm-dialog__confirm--destructive:hover {
    filter: brightness(1.1);
  }
  .chat-confirm-dialog__cancel:focus-visible,
  .chat-confirm-dialog__confirm:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: 2px;
  }
  @media (forced-colors: active) {
    .chat-confirm-dialog { border-color: CanvasText; }
  }
`;
