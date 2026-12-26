/** Shared by the built-in group and direct activity-group presentation. */
export const ACTIVITY_SUMMARY_STYLES = `
  .tp-tool-activity__status {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .tp-group-bar { display: flex; align-items: center; gap: 8px; }
  .tp-group-bar[hidden] { display: none; }
  .tp-group-elapsed {
    color: var(--tplane-chat-text-muted);
    font-size: var(--tplane-chat-font-size-xs);
    font-variant-numeric: tabular-nums;
  }
  .tp-group-stop {
    min-height: 28px;
    padding: 2px 10px;
    border: 1px solid var(--tplane-chat-separator);
    border-radius: var(--tplane-chat-radius-button);
    background: var(--tplane-chat-surface);
    color: var(--tplane-chat-text);
    font: inherit;
    font-size: var(--tplane-chat-font-size-xs);
    cursor: pointer;
  }
  .tp-group-stop:focus-visible { outline: 2px solid var(--tplane-chat-focus-ring); outline-offset: 2px; }
  @media (pointer: coarse) { .tp-group-stop { min-height: 44px; } }
  .tp-group-error .tp-tool-activity__label { color: var(--tplane-chat-error-text); }
  .tp-thread { padding-block-start: 4px; }
  .tp-thread p {
    margin: 6px 0;
    margin-inline-start: 34px;
    color: var(--tplane-chat-text-muted);
    font-size: var(--tplane-chat-font-size-sm);
  }
`;
