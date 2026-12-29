// Angular's emulated encapsulation copies a style block into each component.
// Install the shared rules once, scoped to our host elements.
const HOST = ':where(chat-reasoning, chat-trace, chat-tool-activity, chat-tool-activity-group, chat-tool-calls)';
const TOOL = ':where(chat-tool-activity, chat-tool-call-card)';

const RETRY = ':where(chat-tool-activity, chat-tool-activity-group, chat-tool-calls) button.tp-tool-activity__retry';

// Preserve the cascade of the original unlayered component styles.
export const CHAT_RETRY_STYLES = `
  ${RETRY} {
    min-height:32px; padding:4px 12px; border:1px solid var(--tplane-chat-separator);
    border-radius:var(--tplane-chat-radius-sm); background:var(--tplane-chat-surface);
    color:var(--tplane-chat-text); font:inherit; cursor:pointer;
  }
  ${RETRY}:focus-visible { outline:2px solid var(--tplane-chat-focus-ring); outline-offset:2px; }
  @media (pointer:coarse) { ${RETRY} { min-height:44px; } }
`;

export const CHAT_DISCLOSURE_STYLES = `
  ${HOST} .tp-fold {
    display: flex;
    align-items: center;
    gap: 7px;
    width: fit-content;
    min-width: 0;
    max-width: 100%;
    min-height: 26px;
    padding: 4px 10px;
    box-sizing: border-box;
    background: var(--tplane-chat-surface-alt);
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-launcher);
    font: inherit;
    font-size: var(--tplane-chat-font-size-xs);
    line-height: calc(4 / 3);
    color: var(--tplane-chat-text-muted);
    overflow-wrap: anywhere;
    text-align: start;
    cursor: pointer;
    list-style: none;
  }
  ${HOST} .tp-fold::-webkit-details-marker { display: none; }
  ${HOST} .tp-fold[hidden] { display: none; }
  ${HOST} .tp-fold:hover { background: color-mix(in srgb, var(--tplane-chat-text) 6%, var(--tplane-chat-surface)); }
  ${HOST} .tp-fold:hover, ${HOST} .tp-fold[aria-expanded=true], ${HOST} [open] > .tp-fold { color: var(--tplane-chat-text); }
  ${HOST} .tp-fold:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: 2px; }
  ${HOST} .tp-turn {
    flex: none;
    width: 10px;
    height: 10px;
    transition: transform var(--tplane-chat-motion-duration) var(--tplane-chat-motion-ease);
  }
  ${HOST} .tp-turn:dir(rtl) { scale: -1 1; }
  ${HOST} [aria-expanded=true] > .tp-turn, ${HOST} [open] > summary > .tp-turn { transform: rotate(90deg); }
  ${HOST} .tp-meta { color: var(--tplane-chat-text-muted); font-variant-numeric: tabular-nums; }
  ${HOST} .tp-meta:empty { display: none; }
  ${HOST} .tp-meta::before { content: '·' / ''; margin-inline-end: 6px; }
  @media (pointer: coarse) { ${HOST} .tp-fold { min-height: 44px; } }
  ${HOST} .tp-activity-dot {
    flex: none;
    width: 14px;
    height: 14px;
    box-sizing: border-box;
    border-radius: 50%;
    --signal: var(--tplane-chat-activity-signal);
    background: var(--signal) padding-box;
    border: 3px solid color-mix(in srgb, var(--signal) 16%, transparent);
    animation: tplane-chat-breathe 1.6s ease-in-out infinite;
  }
  ${HOST} .tp-tool-activity__retrying { display: flex; align-items: center; gap: 7px; }
  @media (forced-colors: active) { ${HOST} .tp-activity-dot { border-color: CanvasText; animation: none; } }
  @keyframes tplane-chat-breathe { 50% { border-color: transparent; } }
`;

/** Literal diagnostics are selectable, wrap long identifiers, and keep newlines. */
export const CHAT_TOOL_DATA_STYLES = `
  ${TOOL} .tp-raw {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 4px 14px;
    margin-block: 2px 9px;
    padding: 10px 12px;
    font-size: var(--tplane-chat-font-size-xs);
    line-height: 1.6;
    color: var(--tplane-chat-text-muted);
    background: var(--tplane-chat-surface-alt);
    border-radius: var(--tplane-chat-radius-card);
    overflow-wrap: anywhere;
  }
  ${TOOL} .tp-raw dd { margin: 0; min-width: 0; }
  ${TOOL} .tp-raw pre, ${TOOL} .tp-raw code {
    margin: 0;
    max-height: 280px;
    overflow: auto;
    color: var(--tplane-chat-text);
    font: inherit;
    font-family: var(--tplane-chat-font-mono);
    white-space: pre-wrap;
  }
  @container (max-width: 30rem) {
    ${TOOL} .tp-raw { grid-template-columns: 1fr; gap: 0; }
    ${TOOL} .tp-raw dd + dt { margin-top: 5px; }
  }
`;
