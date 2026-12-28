import { tonePaints } from './tone-styles.js';

const mono = 'var(--tp-answer-ui-mono-used)';
const ink = (name: keyof typeof tonePaints, share = 65) =>
  `color-mix(in srgb, ${tonePaints[name]} ${share}%, var(--listing-ink))`;
const band = (color: string, share: number) =>
  `color-mix(in srgb, ${color} ${share}%, var(--listing-paper))`;
const good = tonePaints.good;
const bad = tonePaints.bad;

export const codeStyles = `
.tp-answer-ui-view .listing {
  --listing-paper: var(--tp-answer-ui-paper-used); --listing-head: var(--tp-answer-ui-tint-used); --listing-ink: var(--tp-answer-ui-ink-used);
  --listing-dim: color-mix(in srgb, var(--tp-answer-ui-muted-used) 85%, var(--listing-ink)); --listing-edge: var(--tp-answer-ui-line-used);
  --listing-key: ${ink('info')}; --listing-text: ${ink('good')}; --listing-number: ${ink('warn')}; --listing-name: var(--listing-key);
  width: 100%; min-width: 0; margin: 0; padding: 0; box-sizing: border-box; overflow: hidden; border: 1px solid var(--listing-edge); border-radius: var(--tp-answer-ui-radius-used);
  font-size: max(13px, 0.8125em); line-height: 1.55; text-align: start; color: var(--listing-ink); background: var(--listing-paper);
}
.tp-answer-ui-view .listing [hidden] { display: none; }
.tp-answer-ui-view .listing-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-block: 4px;
  padding-inline: 12px 4px;
  background: var(--listing-head);
}
.tp-answer-ui-view .listing-head:has(> button[hidden]) { padding-block: 8px; padding-inline-end: 12px; }
.tp-answer-ui-view .listing-name { flex: 1 1 auto; min-width: 0; font-family: ${mono}; font-weight: 600; overflow-wrap: anywhere; }
.tp-answer-ui-view .listing-kind {
  min-width: 0;
  font-family: ${mono};
  color: var(--listing-dim);
  overflow-wrap: anywhere;
}
.tp-answer-ui-view :is(.listing-name, .listing-kind):empty { display: none; }
.tp-answer-ui-view .listing-head button {
  flex: none;
  margin-inline-start: auto;
  min-width: 0;
  min-height: 32px;
  padding: 4px 8px;
  font-size: inherit;
  font-weight: 600;
  border-radius: var(--tp-answer-ui-radius-used);
  color: var(--listing-ink); background: none; box-shadow: none;
}
.tp-answer-ui-view .listing-head button:hover { background: color-mix(in srgb, var(--listing-ink) 9%, transparent); }
.tp-answer-ui-view .listing-head button:focus-visible { outline-color: var(--listing-ink); }
@media (pointer: coarse) { .tp-answer-ui-view .listing-head button { min-height: 44px; } }
.tp-answer-ui-view .listing-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; user-select: none; }
.tp-answer-ui-view .listing pre {
  width: 100%; min-width: 0; min-height: 1.55em; margin: 0; padding: 12px 0; box-sizing: border-box; overflow: visible; border: 0; border-radius: 0;
  font: inherit; font-family: ${mono}; font-variant-ligatures: none; white-space: pre-wrap; overflow-wrap: anywhere; color: inherit; background: none;
}
.tp-answer-ui-view .listing code { display: block; padding: 0; border: 0; border-radius: 0; font: inherit; white-space: inherit; color: inherit; background: none; }
.tp-answer-ui-view .listing-line {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  min-height: 1.55em;
  background: var(--row, none);
}
.tp-answer-ui-view .listing-note {
  grid-column: 2;
  box-sizing: border-box;
  padding: 4px 12px 8px 0;
  color: var(--listing-key);
  font-family: var(--tp-answer-ui-sans-used); white-space: normal; overflow-wrap: anywhere; user-select: none; -webkit-user-select: none;
}
.tp-answer-ui-view .listing-gutter {
  display: flex;
  padding-left: 12px;
  color: var(--listing-dim); user-select: none; -webkit-user-select: none;
}
.tp-answer-ui-view .listing-no { display: none; min-width: calc(var(--digits, 1) * 1ch); margin-right: 12px; text-align: right; }
.tp-answer-ui-view .listing[data-numbers] .listing-no { display: block; }
.tp-answer-ui-view .listing-sign { display: none; width: 1ch; margin-right: 8px; text-align: center; font-weight: 700; }
.tp-answer-ui-view .listing[data-diff] .listing-sign { display: block; }
.tp-answer-ui-view .listing-text { min-width: 0; padding-left: var(--hang, 2ch); padding-right: 12px; text-indent: calc(-1 * var(--hang, 2ch)); }
.tp-answer-ui-view .listing-text[data-split] { word-break: break-all; }
.tp-answer-ui-view .listing [data-whole] { white-space: nowrap; }
.tp-answer-ui-view .listing-line[data-gap] { padding-block: 4px; color: var(--listing-dim); user-select: none; -webkit-user-select: none; }
.tp-answer-ui-view .listing-line[data-change='add'] { --row: ${band(good, 12)}; }
.tp-answer-ui-view .listing-line[data-change='remove'] { --row: ${band(bad, 12)}; }
.tp-answer-ui-view [data-change='add'] .listing-sign { color: color-mix(in srgb, ${good} 70%, var(--listing-ink)); }
.tp-answer-ui-view [data-change='remove'] .listing-sign { color: color-mix(in srgb, ${bad} 70%, var(--listing-ink)); }
.tp-answer-ui-view .listing-line[data-mark] { --row: ${band('var(--tp-answer-ui-mark-used)', 16)}; }
.tp-answer-ui-view .listing:not([data-numbers]) .listing-line[data-mark] .listing-text { font-weight: 600; }
.tp-answer-ui-view .listing-line[data-mark] .listing-gutter { font-weight: 700; color: var(--listing-ink); }
.tp-answer-ui-view .listing [data-token='keyword'], .tp-answer-ui-view .listing [data-token='flag'] { color: var(--listing-key); }
.tp-answer-ui-view .listing [data-token='string'] { color: var(--listing-text); }
.tp-answer-ui-view .listing [data-token='number'] { color: var(--listing-number); }
.tp-answer-ui-view .listing [data-token='name'] { color: var(--listing-name); }
.tp-answer-ui-view .listing [data-token='comment'] { font-style: italic; color: var(--listing-dim); }
.tp-answer-ui-view .listing :is([data-token='prompt'], [data-token='output']) { color: var(--listing-dim); }
.tp-answer-ui-view .listing [data-token='prompt'] { user-select: none; -webkit-user-select: none; }
.tp-answer-ui-view .listing [data-token='more'] { margin-left: 1ch; font-style: italic; color: var(--listing-dim); }
.tp-answer-ui-view .listing [data-token='command'] { font-weight: 700; }
.tp-answer-ui-view .listing[data-look='terminal'] {
  --listing-paper: var(--tp-answer-ui-ink-used); --listing-ink: var(--tp-answer-ui-paper-used);
  --listing-dim: color-mix(in srgb, var(--listing-ink) 64%, var(--listing-paper)); --listing-edge: color-mix(in srgb, var(--listing-ink) 20%, var(--listing-paper));
  --listing-head: color-mix(in srgb, var(--listing-ink) 6%, var(--listing-paper)); --listing-name: var(--listing-number); border-color: var(--listing-paper);
}
@supports (color: oklch(from red calc(min(l * 0.6, 0.25)) c h)) {
  .tp-answer-ui-view .listing { --listing-name: color-mix(in srgb, oklch(from ${tonePaints.info} l c calc(h + 45)) 65%, var(--listing-ink)); }
  .tp-answer-ui-view .listing[data-look='terminal'] {
    --listing-paper: oklch(from var(--tp-answer-ui-paper-used) calc(min(l * 0.6, 0.25)) calc(min(c, 0.04)) h / 1);
    --listing-ink: oklch(from var(--tp-answer-ui-paper-used) 0.96 calc(min(c, 0.02)) h / 1);
  }
}
@media (forced-colors: active) {
  .tp-answer-ui-view .listing-line[data-mark] { outline: 1px solid Highlight; outline-offset: -1px; }
  .tp-answer-ui-view .listing-head button { box-shadow: none; border: 1px solid ButtonText; }
}
@media (prefers-reduced-motion: no-preference) {
  .tp-answer-ui-view .listing-line { transition: background-color 0.16s ease-out; }
}
`;
