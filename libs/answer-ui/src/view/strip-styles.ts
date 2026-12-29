const view = '.tp-answer-ui-view';
const root = `${view} .fraction-strip`;
const compact = '.tp-answer-ui-view .strip-compact';
export const stripStyles = `
${root} { display: grid; width: 100%; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 12px 16px; box-sizing: border-box; border-radius: var(--tp-answer-ui-radius-used); background: var(--tp-answer-ui-paper-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); }
${root} > strong { font-weight: 600; margin-bottom: 2px; }
${root} > span:not(.strip-track) { font-size: max(13px, .875em); font-weight: 500; }
${view} .strip-track, ${view} .strip-whole { display: flex; height: 26px; }
${view} .strip-track { gap: 8px; }
${view} .strip-track:not(:last-child) { margin-bottom: 8px; }
${view} .strip-whole, ${view} .strip-whole > span { flex: 1 1 0; min-width: 0; }
${view} .strip-whole { background: var(--tp-answer-ui-paper-used); border-radius: 4px; box-shadow: 0 0 0 1px var(--tp-answer-ui-muted-used); overflow: hidden; }
${view} .strip-whole > span + span { box-shadow: inset 1px 0 0 color-mix(in srgb, var(--tp-answer-ui-muted-used) 80%, var(--tp-answer-ui-paper-used)); }
${view} .strip-filled { background: var(--tp-answer-ui-mark-used); }
${view} .strip-dense {
  --strip-fill: linear-gradient(to right, var(--tp-answer-ui-mark-used) var(--share), var(--tp-answer-ui-paper-used) var(--share));
  background: var(--strip-fill);
}
${view} .strip-ruled {
  --rule-start: max(calc(var(--piece) - .5px), calc(var(--piece) * .8));
  background: repeating-linear-gradient(to right, transparent 0 var(--rule-start), var(--tp-answer-ui-line-used) var(--rule-start) var(--piece)),
    var(--strip-fill);
}
${view} .strip-whole .strip-filled + span { box-shadow: inset 1px 0 0 var(--tp-answer-ui-paper-used); }
${compact} {
  container-type: inline-size; grid-template-columns: min(38%, 12em) minmax(0, 1fr);
  align-items: center; gap: 6px 12px; line-height: 1.3; overflow-wrap: anywhere;
}
${compact} > strong { grid-column: 1 / -1; }
${compact} :is(.strip-track, .strip-whole) { height: 16px; }
${compact} .strip-track:not(:last-child) { margin-bottom: 0; }
@container (max-width: 18em) {
  ${compact} > span { grid-column: 1 / -1; }
}
@media (forced-colors: active) {
  ${view} .strip-whole { outline: 1px solid CanvasText; }
  ${view} .strip-whole > span { outline: 1px solid CanvasText; }
  ${view} .strip-filled { forced-color-adjust: none; background: Highlight; }
  ${view} .strip-dense {
    forced-color-adjust: none;
    --tp-answer-ui-mark-used: Highlight;
    --tp-answer-ui-paper-used: Canvas;
    --tp-answer-ui-line-used: CanvasText;
  }
}
`;
