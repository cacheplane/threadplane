// libs/angular/chat/src/lib/styles/chat-message.styles.ts
export const CHAT_MESSAGE_STYLES = `
  /* Contain absolute speaker labels for every role inside transcript scrolling. */
  :host { display: block; position: relative; min-width: 0; overflow-wrap: anywhere; }
  .chat-message__speaker {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  :host([data-role="user"]) {
    display: flex;
    flex-direction: column;
    margin-top: 0.5rem;
  }
  :host([data-role="user"][data-prev-role="assistant"]) { margin-top: 1.5rem; }
  :host([data-role="assistant"]) {
    margin-top: 1.5rem;
    color: var(--tplane-chat-text);
    line-height: var(--tplane-chat-line-height);
    font-size: var(--tplane-chat-font-size);
    max-width: 100%;
  }
  :host([data-role="assistant"]):first-child { margin-top: 0; }

  .chat-message__bubble {
    /* Follow the conversation direction even when dir="auto" changes the text direction. */
    align-self: flex-end;
    max-width: 80%;
    width: fit-content;
    box-sizing: border-box;
    padding: 8px 12px;
    border-radius: var(--tplane-chat-radius-bubble);
    background: var(--tplane-chat-primary);
    color: var(--tplane-chat-on-primary);
    white-space: pre-wrap;
    line-height: var(--tplane-chat-line-height-tight);
    font-size: var(--tplane-chat-font-size);
  }

  .chat-message__assistant-body {
    padding-inline: 4px 12px;
  }

  .chat-message__caret {
    display: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    vertical-align: middle;
    margin-left: 4px;
    margin-bottom: 2px;
    background: radial-gradient(circle at 30% 30%,
      var(--tplane-chat-text) 0%,
      var(--tplane-chat-text-muted) 70%,
      transparent 100%);
    box-shadow: 0 0 6px var(--tplane-chat-text-muted);
    animation: tplane-chat-caret-fade-in 200ms ease-out 300ms forwards,
               tplane-chat-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) 500ms infinite;
    opacity: 0;
  }
  :host([data-role="assistant"][data-current="true"][data-streaming="true"]) .chat-message__caret {
    display: inline-block;
  }

  .chat-message__controls {
    display: none;
    flex-wrap: wrap;
    gap: 1rem;
    opacity: 0;
    transition: opacity var(--tplane-chat-motion-duration-slow) var(--tplane-chat-motion-ease);
    pointer-events: none;
  }
  :host([data-role="assistant"]) .chat-message__controls {
    display: flex;
    padding-inline: 4px 12px;
  }
  /* Under a user message the wrapper stays visible: the version switcher is
     always shown, and the Edit row reveals itself on hover and focus. */
  :host([data-role="user"]) .chat-message__controls {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 0.5rem;
    opacity: 1;
    pointer-events: auto;
  }
  :host([data-role="assistant"]:hover) .chat-message__controls,
  :host([data-role="assistant"]:focus-within) .chat-message__controls,
  :host([data-current="true"]) .chat-message__controls {
    opacity: 1;
    pointer-events: auto;
  }
  /* Must match chat-message-actions' reveal query: if only the inner row is
     revealed, its buttons are tappable inside this still-transparent wrapper. */
  @media (max-width: 768px), (hover: none) {
    :host([data-role="assistant"]) .chat-message__controls { opacity: 1; pointer-events: auto; }
  }
`;
