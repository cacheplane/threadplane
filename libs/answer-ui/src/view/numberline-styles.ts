const root = '.tp-answer-ui-view .numberline';
export const numberlineStyles = `
${root} { width: 100%; min-width: 0; padding: 12px 16px; border-radius: var(--tp-answer-ui-radius-used); background: var(--tp-answer-ui-paper-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); box-sizing: border-box; }
${root} .nl-heading, ${root} .nl-ends { display: flex; justify-content: space-between; align-items: baseline; gap: 4px 12px; flex-wrap: wrap; font-weight: 600; }
${root} .nl-value, ${root} .nl-bounds { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
${root} .nl-value { margin-inline-start: auto; padding: 2px 8px; border-radius: 5px; background: var(--tp-answer-ui-tint-used); font-weight: 650; }
${root} .nl-bounds { color: var(--tp-answer-ui-muted-used); font-size: max(13px, .875em); font-weight: 500; }
${root} .nl-drawing { display: block; margin: 20px 6px 0; position: relative; isolation: isolate; font-size: max(13px, .88em); }
${root} .nl-track { display: block; position: relative; height: 2px; background: currentColor; }
${root} .nl-division, ${root} .nl-track::before, ${root} .nl-track::after { content: ''; position: absolute; top: -4px; border-left: 1px solid; height: 10px; }
${root} .nl-track::before { left: 0; }
${root} .nl-track::after { right: 0; }
${root} .nl-interval { position: absolute; height: 6px; top: -2px; background: var(--tp-answer-ui-mark-used); }
${root} .nl-open, ${root} .nl-closed, ${root} .nl-point { position: absolute; width: 10px; height: 10px; border-radius: 50%; border: 2px solid currentColor; background: currentColor; top: 50%; transform: translate(-50%, -50%); box-sizing: border-box; }
${root} .nl-open { background: var(--tp-answer-ui-paper-used); }
${root} .nl-interval > span { left: 0; z-index: 1; width: 14px; height: 14px; }
${root} .nl-interval > span:last-child { left: 100%; }
${root} .nl-ends { position: relative; font-weight: 500; color: var(--tp-answer-ui-muted-used); padding-block: 8px 4px; }
${root} .nl-ends > span { background: var(--tp-answer-ui-paper-used); }
${root} .nl-row { position: relative; display: block; padding-block: 4px; }
${root} .nl-row::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; border-top: 1px solid var(--tp-answer-ui-line-used); }
${root} .nl-name { position: relative; display: inline-block; padding-inline: 3px; background: var(--tp-answer-ui-paper-used); overflow-wrap: anywhere; }
${root} .nl-cursor { position: absolute; top: -12px; bottom: 0; margin-left: -1px; border-left: 2px dashed var(--tp-answer-ui-mark-used); pointer-events: none; }
${root} .nl-cursor::before { content: ''; position: absolute; top: -2px; left: -6px; border: 5px solid transparent; border-top: 7px solid var(--tp-answer-ui-mark-used); }
${root} > label { display: block; padding: 0; margin-top: 8px; background: transparent; box-shadow: none; }
${root} input[type="range"] { display: block; }
@media (forced-colors: active) {
  ${root} .nl-value { outline: 1px solid CanvasText; }
  ${root} .nl-track, ${root} .nl-point { forced-color-adjust: none; color: CanvasText; background: CanvasText; }
  ${root} .nl-interval { background: Highlight; }
  ${root} .nl-open { background: Canvas; }
  ${root} .nl-cursor { forced-color-adjust: none; border-left-color: Highlight; }
  ${root} .nl-cursor::before { border-top-color: Highlight; }
}
`;
