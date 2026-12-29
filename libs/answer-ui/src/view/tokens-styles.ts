import { tonePaints } from './tone-styles.js';

const mono = 'var(--tp-answer-ui-mono-used)';
const paints = [
  ['ink', 'var(--tp-answer-ui-ink-used)'],
  ['muted', 'var(--tp-answer-ui-muted-used)'],
  ['signal', 'var(--tp-answer-ui-mark-used)'],
  ['tint', 'var(--tp-answer-ui-tint-used)'],
  ['paper', 'var(--tp-answer-ui-paper-used)'],
  ...Object.entries(tonePaints),
];

export const tokensStyles = `.tp-answer-ui-view .tokens {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  box-sizing: border-box;
  text-align: start;
}
.tp-answer-ui-view .tokens [hidden] { display: none; }
.tp-answer-ui-view .tokens-name { font-weight: 600; }
.tp-answer-ui-view .tokens-row { margin-block: -4px; }
.tp-answer-ui-view .token {
  --chip: var(--tp-answer-ui-tint-used);
  box-sizing: border-box;
  display: inline-block;
  vertical-align: baseline;
  min-width: 0;
  max-width: calc(100% - 4px);
  margin: 4px 2px;
  padding: 4px 8px;
  border: 1px solid transparent;
  border-radius: var(--tp-answer-ui-radius-used);
  font: 500 max(14px, 0.9375em)/1.35 ${mono};
  font-variant-ligatures: none;
  text-align: start;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--tp-answer-ui-ink-used); background: var(--chip);
}
${paints.map(([name, color]) => `.tp-answer-ui-view .token[data-paint='${name}'] { --paint: ${color}; }`).join('\n')}
.tp-answer-ui-view .token[data-paint] {
  --chip: color-mix(in srgb, var(--paint) 16%, var(--tp-answer-ui-paper-used));
  border-color: color-mix(in srgb, var(--paint) 60%, var(--tp-answer-ui-line-used));
}
.tp-answer-ui-view .token[data-plain]:not([data-paint]) { margin: 0; padding: 0 2px; background: none; color: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view .token[data-plain]:not([data-paint], [hidden]) { display: inline; line-height: 1.8; }
.tp-answer-ui-view .token[data-mark] { border-color: var(--tp-answer-ui-ink-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-ink-used); font-weight: 700; }
.tp-answer-ui-view .tokens-row button.token {
  min-width: 0;
  min-height: 36px;
  cursor: pointer;
  color: var(--tp-answer-ui-ink-used);
  background: var(--chip);
  box-shadow: none;
}
.tp-answer-ui-view .tokens-row button.token:where(:not([data-paint])) { border-color: color-mix(in srgb, var(--tp-answer-ui-ink-used) 24%, transparent); }
.tp-answer-ui-view .tokens-row button.token:hover:not(:disabled, [aria-disabled='true'], [aria-pressed='true']) { border-color: var(--tp-answer-ui-muted-used); }
.tp-answer-ui-view .tokens-row button.token[aria-pressed='true'] { border-color: var(--tp-answer-ui-ink-used); color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-ink-used); }
.tp-answer-ui-view .tokens-row button.token:is(:disabled, [aria-disabled='true']) { cursor: default; color: var(--tp-answer-ui-muted-used); background: var(--tp-answer-ui-paper-used); box-shadow: none; }
.tp-answer-ui-view .tokens-row button.token[aria-pressed='true']:is(:disabled, [aria-disabled='true']) { color: var(--tp-answer-ui-paper-used); background: var(--tp-answer-ui-muted-used); border-color: var(--tp-answer-ui-muted-used); }
@media (pointer: coarse) { .tp-answer-ui-view .tokens-row button.token { min-height: 44px; } }
.tp-answer-ui-view .tokens-meaning {
  display: grid;
  padding: 12px 16px;
  border: 1px solid var(--tp-answer-ui-line-used);
  border-radius: var(--tp-answer-ui-radius-used);
  background: var(--tp-answer-ui-tint-used);
}
/* Overlap the definitions to reserve space for the longest one. */
.tp-answer-ui-view .tokens-meaning > * {
  grid-area: 1 / 1;
  min-width: 0;
  display: grid;
  gap: 4px;
  align-content: start;
}
.tp-answer-ui-view .tokens-room { visibility: hidden; }
.tp-answer-ui-view .tokens-meaning b { font: 700 max(14px, 0.9375em)/1.35 ${mono}; font-variant-ligatures: none; white-space: pre-wrap; overflow-wrap: anywhere; unicode-bidi: plaintext; }
.tp-answer-ui-view .tokens-meaning b:empty::before { content: '\\00a0'; }
.tp-answer-ui-view .tokens-list {
  display: grid;
  grid-template-columns: fit-content(45%) minmax(0, 1fr);
  gap: 8px 12px;
  margin: 0;
  padding: 0;
}
.tp-answer-ui-view .tokens-list > div {
  display: grid;
  grid-template-columns: subgrid;
  grid-column: 1 / -1;
  align-items: baseline;
}
.tp-answer-ui-view .tokens-list > div + div { padding-top: 8px; border-top: 1px solid var(--tp-answer-ui-line-used); }
.tp-answer-ui-view .tokens-list dt { min-width: 0; margin: 0; font-weight: inherit; }
.tp-answer-ui-view .tokens-list .token { margin: 0; }
.tp-answer-ui-view .tokens-list > [data-long] { row-gap: 4px; }
.tp-answer-ui-view .tokens-list > [data-long] > * { grid-column: 1 / -1; }
.tp-answer-ui-view .tokens-list dd { min-width: 0; margin: 0; }
.tp-answer-ui-view .tokens-list > [data-mark] dd { font-weight: 600; }
.tp-answer-ui-view .tokens-list > [data-mark] .token { border-color: var(--tp-answer-ui-ink-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-ink-used); font-weight: 700; }
@media (forced-colors: active) {
  .tp-answer-ui-view .token[data-mark], .tp-answer-ui-view .tokens-list > [data-mark] .token { outline: 2px solid Highlight; }
  .tp-answer-ui-view .token[data-plain] { border-color: Canvas; color: CanvasText; }
  .tp-answer-ui-view .tokens-row button.token { border-color: ButtonText; }
  .tp-answer-ui-view .tokens-row button.token[aria-pressed='true'] { outline: 2px solid Highlight; }
}
`;
