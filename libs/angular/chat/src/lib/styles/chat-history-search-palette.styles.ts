// libs/angular/chat/src/lib/styles/chat-history-search-palette.styles.ts
export const CHAT_HISTORY_SEARCH_PALETTE_STYLES = `
  :host { display: contents; }
  .chat-history-search-palette {
    --search-accent: var(--tplane-chat-search-accent, #ffaf00);
    --search-active: color-mix(in srgb, var(--search-ink) 7%, var(--search-bg));
    --search-ink: var(--tplane-chat-text);
    --search-bg: var(--tplane-chat-bg);
    --search-muted: var(--tplane-chat-text-muted);
    --search-edge: var(--tplane-chat-separator);
    box-sizing: border-box;
    width: min(590px, calc(100vw - 32px));
    max-height: calc(var(--tplane-chat-viewport-height, 100dvh) - 32px);
    margin: auto;
    top: var(--tplane-chat-viewport-top, 0px);
    bottom: calc(100% - var(--tplane-chat-viewport-height, 100dvh) - var(--tplane-chat-viewport-top, 0px));
    padding: 0;
    overflow: auto;
    overscroll-behavior: contain;
    overflow-wrap: anywhere;
    background: var(--search-bg);
    color: var(--search-ink);
    border: 1px solid var(--search-edge);
    border-radius: var(--tplane-chat-radius-sheet);
    box-shadow: var(--tplane-chat-elevation-float);
    font: inherit;
    line-height: 1.45;
  }
  .chat-history-search-palette::backdrop { background: var(--tplane-chat-scrim); }
  .chat-history-search-palette__panel {
    container-type: inline-size;
    max-height: calc(var(--tplane-chat-viewport-height, 100dvh) - 34px);
    display: flex;
    flex-direction: column;
  }
  .chat-history-search-palette__panel > :not([role="listbox"]) { flex: none; }
  .chat-history-search-palette svg {
    flex: none;
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.65;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .chat-history-search-palette__input-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px 9px 20px;
    border-bottom: 2px solid var(--search-edge);
  }
  .chat-history-search-palette__input-row:has(input:focus) { border-bottom-color: var(--search-accent); }
  .chat-history-search-palette__input-row input {
    flex: 1;
    min-width: 0;
    height: 44px;
    padding: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 1.125rem;
    letter-spacing: -0.015em;
    border: 0;
    outline: none;
  }
  .chat-history-search-palette__input-row input::placeholder { color: var(--search-muted); }
  .chat-history-search-palette button {
    border: 0;
    border-radius: var(--tplane-chat-radius-card);
    display: grid;
    place-items: center;
    min-width: 44px;
    min-height: 44px;
    font: inherit;
    color: var(--search-muted);
    cursor: pointer;
    background: transparent;
  }
  .chat-history-search-palette button:hover, .chat-history-search-palette__reset button { background: var(--search-active); color: var(--search-ink); }
  .chat-history-search-palette button:focus-visible {
    outline: 2px solid var(--tplane-chat-focus-ring);
    outline-offset: -2px;
  }
  .chat-history-search-palette__description, .chat-history-search-palette__status {
    color: var(--search-muted);
    font-size: 0.8125rem;
    margin: 14px 22px 6px;
  }
  .chat-history-search-palette__status { font-weight: 600; }
  .chat-history-search-palette__panel:not(:has([role="option"])) .chat-history-search-palette__status {
    margin: 28px 16px;
    text-align: center;
    color: var(--search-ink);
    font-size: 1rem;
  }
  .chat-history-search-palette__panel:has(.chat-history-search-palette__reset) .chat-history-search-palette__status { margin-bottom: 4px; }
  .chat-history-search-palette__reset {
    text-align: center;
    color: var(--search-muted);
    font-size: 0.875rem;
    padding: 0 16px 24px;
  }
  .chat-history-search-palette__reset button { margin: 14px auto 0; padding-inline: 16px; }
  .chat-history-search-palette__skeleton { padding: 0 16px 12px; }
  .chat-history-search-palette__skeleton span {
    display: block;
    margin-bottom: 6px;
    height: 36px;
    border-radius: var(--tplane-chat-radius-card);
    background: var(--search-active);
  }
  .chat-history-search-palette [role="listbox"] {
    flex: 1 1 auto;
    min-height: 0;
    max-height: 20rem;
    margin: 0;
    padding: 0 9px;
    list-style: none;
    overflow-y: auto;
    overscroll-behavior: contain;
    scroll-padding-block: 4px;
  }
  .chat-history-search-palette [role="listbox"]:has([role="option"]) { margin-bottom: 9px; }
  .chat-history-search-palette [role="option"] {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    cursor: pointer;
    padding: 9px 14px;
    box-sizing: border-box;
    min-height: 60px;
    border-radius: var(--tplane-chat-radius-menu);
  }
  .chat-history-search-palette [role="option"][aria-disabled="true"] { cursor: wait; opacity: 0.65; }
  .chat-history-search-palette [aria-selected="true"] { background: var(--search-active); }
  .chat-history-search-palette [aria-selected="true"]::before {
    content: "";
    position: absolute;
    inset-inline-start: 0;
    top: 16px;
    bottom: 16px;
    width: 3px;
    border-radius: var(--tplane-chat-radius-sm);
    background: var(--search-accent);
  }
  .chat-history-search-palette__text { min-width: 0; flex: 1; font-size: 0.9375rem; }
  .chat-history-search-palette__row-title { font-weight: 550; letter-spacing: -0.01em; }
  .chat-history-search-palette mark {
    color: inherit;
    background: color-mix(in srgb, var(--search-accent) 27%, transparent);
    border-radius: var(--tplane-chat-radius-sm);
  }
  .chat-history-search-palette__row-subtitle, .chat-history-search-palette__date, .chat-history-search-palette__footer {
    display: block;
    font-size: 0.8125rem;
    color: var(--search-muted);
  }
  .chat-history-search-palette__date { max-width: 30%; }
  .chat-history-search-palette [role="option"] svg:first-child { color: var(--search-muted); }
  .chat-history-search-palette [role="option"] svg:last-child { width: 16px; height: 16px; visibility: hidden; }
  .chat-history-search-palette [aria-selected="true"] svg:last-child { visibility: visible; }
  .chat-history-search-palette__footer {
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: flex-end;
    padding: 12px 20px;
    border-top: 1px solid var(--search-edge);
  }
  .chat-history-search-palette__footer span { margin-inline-end: 10px; }
  .chat-history-search-palette kbd {
    font: inherit;
    padding: 0 5px;
    border: 1px solid var(--search-edge);
    border-radius: var(--tplane-chat-radius-sm);
    color: var(--search-ink);
  }
  @container (max-width: 450px) {
    .chat-history-search-palette__footer, .chat-history-search-palette__date { display: none; }
    .chat-history-search-palette [role="option"] { padding: 10px; gap: 9px; }
    .chat-history-search-palette__input-row { gap: 4px; padding-inline: 14px 6px; }
    .chat-history-search-palette__input-row input { font-size: 1rem; }
  }
  @media (max-height: 480px), (pointer: coarse) {
    .chat-history-search-palette__footer { display: none; }
  }
  @media (forced-colors: active) {
    .chat-history-search-palette__input-row input:focus-visible {
      outline: 2px solid var(--tplane-chat-focus-ring);
      outline-offset: -2px;
    }
    .chat-history-search-palette [aria-selected="true"] { border: 2px solid Highlight; }
  }
`;
