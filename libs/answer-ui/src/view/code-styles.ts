export const mono = `ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace`;
/** A color of the page, strong enough to read as code on the back of a listing. */
const ink = (name: string, color: string, share = 65) =>
  `color-mix(in srgb, var(--tp-answer-ui-${name}-used, ${color}) ${share}%, var(--listing-ink))`;
/** The back of a line that stands out. */
const band = (color: string, share: number) =>
  `color-mix(in srgb, ${color} ${share}%, var(--listing-paper))`;
const good = 'var(--tp-answer-ui-good-used, #1a7f4b)';
const bad = 'var(--tp-answer-ui-bad-used, #c0392b)';

/** The part of the default style sheet for listings of code. It is placed inside `answerUiStyles`. */
export const codeStyles = `/* A host often has a style for every pre and code in its text. This look replaces it. */
.tp-answer-ui-view .listing {
  --listing-paper: color-mix(in srgb, var(--tp-answer-ui-tint-used) 50%, var(--tp-answer-ui-paper-used)); --listing-ink: var(--tp-answer-ui-ink-used);
  --listing-dim: color-mix(in srgb, var(--tp-answer-ui-muted-used) 85%, var(--listing-ink)); --listing-edge: var(--tp-answer-ui-line-used);
  --listing-key: ${ink('info', '#1d5fc4')}; --listing-text: ${ink('good', '#1a7f4b')}; --listing-number: ${ink('warn', '#b45309')}; --listing-name: var(--listing-key);
  width: 100%; min-width: 0; margin: 0; padding: 0; box-sizing: border-box; overflow: hidden; border: 1px solid var(--listing-edge); border-radius: 12px;
  font-size: max(13px, 0.8125em); line-height: 1.55; text-align: start; color: var(--listing-ink); background: var(--listing-paper);
}
.tp-answer-ui-view .listing [hidden] { display: none; }
.tp-answer-ui-view .listing-head { display: flex; align-items: baseline; gap: 10px; padding: 4px 4px 4px 12px; border-bottom: 1px solid var(--listing-edge); }
/* The language and the button stay beside the first line of a long name. The button brings its own room. Without it the words need some. */
.tp-answer-ui-view .listing-head:has(> button[hidden]) { padding-block: 8px; padding-inline-end: 12px; }
.tp-answer-ui-view .listing-name { flex: 1 1 auto; min-width: 0; font-family: ${mono}; font-weight: 600; overflow-wrap: anywhere; }
.tp-answer-ui-view .listing-kind { flex: none; margin-inline-start: auto; color: var(--listing-dim); }
.tp-answer-ui-view .listing-name:empty { display: none; }
.tp-answer-ui-view .listing-name:empty + .listing-kind { margin-inline-start: 0; margin-inline-end: auto; }
/* Small and quiet: the code is what the listing is for. */
.tp-answer-ui-view .listing-head button {
  position: relative; flex: none; min-width: 0; min-height: 28px; padding: 3px 10px; font-size: inherit; font-weight: 550; border-radius: 7px;
  color: var(--listing-ink); background: none; box-shadow: inset 0 0 0 1px var(--listing-edge);
}
.tp-answer-ui-view .listing-head button:hover { background: color-mix(in srgb, var(--listing-ink) 9%, transparent); }
.tp-answer-ui-view .listing-head button:focus-visible { outline-color: var(--listing-ink); }
/* A finger gets more room than the button shows. */
@media (pointer: coarse) { .tp-answer-ui-view .listing-head button::after { content: ''; position: absolute; inset: -8px -6px; } }
.tp-answer-ui-view .listing-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; user-select: none; }
.tp-answer-ui-view .listing pre {
  width: 100%; min-width: 0; min-height: 1.55em; margin: 0; padding: 10px 0; box-sizing: border-box; overflow: visible; border: 0; border-radius: 0;
  font: inherit; font-family: ${mono}; white-space: pre-wrap; overflow-wrap: anywhere; color: inherit; background: none;
}
.tp-answer-ui-view .listing code { display: block; padding: 0; border: 0; border-radius: 0; font: inherit; white-space: inherit; color: inherit; background: none; }
.tp-answer-ui-view .listing-line { display: flex; min-height: 1.55em; background: var(--row, none); }
/* The numbers and signs have a column of their own, which a line that goes on below leaves free. */
.tp-answer-ui-view .listing-gutter {
  flex: none; display: flex; padding-left: 9px; border-left: 3px solid transparent;
  color: var(--listing-dim); user-select: none; -webkit-user-select: none;
}
.tp-answer-ui-view .listing-no { display: none; min-width: calc(var(--digits, 1) * 1ch); margin-right: 12px; text-align: right; }
.tp-answer-ui-view .listing[data-numbers] .listing-no { display: block; }
.tp-answer-ui-view .listing-sign { display: none; width: 1ch; margin-right: 8px; text-align: center; font-weight: 700; }
.tp-answer-ui-view .listing[data-diff] .listing-sign { display: block; }
.tp-answer-ui-view .listing-text { flex: 1 1 0; min-width: 0; padding-left: var(--hang, 2ch); padding-right: 12px; text-indent: calc(-1 * var(--hang, 2ch)); }
/* A long word breaks where the line ends. Set below whole, it would leave its indent alone on the line. */
.tp-answer-ui-view .listing-text[data-split] { word-break: break-all; }
.tp-answer-ui-view .listing [data-whole] { white-space: nowrap; }
/* Lines left out: a quiet row between two edges, which a selection passes over. */
.tp-answer-ui-view .listing-line[data-gap] { margin-block: 3px; border-block: 1px dashed var(--listing-edge); color: var(--listing-dim); user-select: none; -webkit-user-select: none; }
.tp-answer-ui-view .listing-line[data-change='add'] { --row: ${band(good, 18)}; }
.tp-answer-ui-view .listing-line[data-change='remove'] { --row: ${band(bad, 16)}; }
.tp-answer-ui-view [data-change='add'] .listing-sign { color: color-mix(in srgb, ${good} 70%, var(--listing-ink)); }
.tp-answer-ui-view [data-change='remove'] .listing-sign { color: color-mix(in srgb, ${bad} 70%, var(--listing-ink)); }
/* A marked line has a bar and a darker number as well as a band, for readers who cannot tell the band. */
.tp-answer-ui-view .listing-line[data-mark] { --row: ${band('var(--tp-answer-ui-mark-used)', 24)}; }
.tp-answer-ui-view .listing-line[data-mark] .listing-gutter { border-left-color: var(--tp-answer-ui-mark-used); font-weight: 700; color: var(--listing-ink); }
.tp-answer-ui-view .listing [data-token='keyword'], .tp-answer-ui-view .listing [data-token='flag'] { color: var(--listing-key); }
.tp-answer-ui-view .listing [data-token='string'] { color: var(--listing-text); }
.tp-answer-ui-view .listing [data-token='number'] { color: var(--listing-number); }
.tp-answer-ui-view .listing [data-token='name'] { color: var(--listing-name); }
.tp-answer-ui-view .listing [data-token='comment'] { font-style: italic; color: var(--listing-dim); }
.tp-answer-ui-view .listing :is([data-token='prompt'], [data-token='output']) { color: var(--listing-dim); }
.tp-answer-ui-view .listing [data-token='prompt'] { user-select: none; -webkit-user-select: none; }
/* What is left out of a very long line, in the look of a gap. A selection takes it along, as it would be short without a word. */
.tp-answer-ui-view .listing [data-token='more'] { margin-left: 1ch; border-bottom: 1px dashed var(--listing-edge); color: var(--listing-dim); }
.tp-answer-ui-view .listing [data-token='command'] { font-weight: 700; }
/* A command line is light on dark, on a light page as well. Without relative colors it is the page turned around. */
.tp-answer-ui-view .listing[data-look='terminal'] {
  --listing-paper: var(--tp-answer-ui-ink-used); --listing-ink: var(--tp-answer-ui-paper-used);
  --listing-dim: color-mix(in srgb, var(--listing-ink) 64%, var(--listing-paper)); --listing-edge: color-mix(in srgb, var(--listing-ink) 20%, var(--listing-paper));
  --listing-name: var(--listing-number); border-color: var(--listing-paper);
}
@supports (color: oklch(from red calc(min(l * 0.6, 0.25)) c h)) {
  /* Names are as strong as keywords, in a color of their own. */
  .tp-answer-ui-view .listing { --listing-name: color-mix(in srgb, oklch(from var(--tp-answer-ui-info-used, #1d5fc4) l c calc(h + 45)) 65%, var(--listing-ink)); }
  .tp-answer-ui-view .listing[data-look='terminal'] {
    --listing-paper: oklch(from var(--tp-answer-ui-paper-used) calc(min(l * 0.6, 0.25)) calc(min(c, 0.04)) h / 1);
    --listing-ink: oklch(from var(--tp-answer-ui-paper-used) 0.96 calc(min(c, 0.02)) h / 1);
  }
}
@media (forced-colors: active) {
  .tp-answer-ui-view .listing-gutter { border-left-color: Canvas; }
  .tp-answer-ui-view .listing-line[data-mark] .listing-gutter { border-left-color: Highlight; }
  .tp-answer-ui-view .listing-line[data-mark] { outline: 1px solid Highlight; outline-offset: -1px; }
  .tp-answer-ui-view .listing-head button { box-shadow: none; border: 1px solid ButtonText; }
}
@media (prefers-reduced-motion: no-preference) {
  .tp-answer-ui-view .listing-line, .tp-answer-ui-view .listing-gutter { transition: background-color 0.16s ease-out, border-color 0.16s ease-out; }
}
`;
