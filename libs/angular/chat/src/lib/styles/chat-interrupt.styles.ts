export const CHAT_INTERRUPT_STYLES = `
  :host { display: block; }
  .chat-interrupt {
    box-sizing: border-box;
    max-height: min(60dvh, 40rem);
    overflow: auto;
    overflow-wrap: anywhere;
  }
  .chat-interrupt__body { margin: 0; white-space: pre-wrap; max-width: 100%; }
  @media (forced-colors: active) {
    .chat-interrupt { border-color: CanvasText; }
  }
`;
