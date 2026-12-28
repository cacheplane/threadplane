const root = '.tp-answer-ui-view .distribution';

export const distributionStyles = `
${root} { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; width: 100%; min-width: 0; padding: 12px 16px; box-sizing: border-box; border-radius: var(--tp-answer-ui-radius-used); background: var(--tp-answer-ui-paper-used); box-shadow: inset 0 0 0 1px var(--tp-answer-ui-line-used); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
${root} .dist-head, ${root} .dist-ends, ${root} .dist-stats, ${root} .dist-details { display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: baseline; justify-content: space-between; }
${root} .dist-title, ${root} .dist-stat, ${root} .dist-count { font-weight: 600; }
${root} .dist-total, ${root} .dist-bins, ${root} .dist-box { font-size: max(13px, .875em); line-height: 1.4; }
${root} .dist-total, ${root} .dist-axis, ${root} .dist-ends, ${root} .dist-details { color: var(--tp-answer-ui-muted-used); }
${root} .dist-bins { display: grid; grid-template-columns: fit-content(46%) minmax(0, 1fr) max-content; grid-template-rows: auto; grid-auto-rows: minmax(1.8em, 1fr); column-gap: 12px; align-items: center; }
${root} .dist-axis { padding-bottom: 4px; font-weight: 500; text-align: right; }
${root} .dist-axis + .dist-axis { grid-column: span 2; }
${root} .dist-bar { align-self: stretch; background: var(--tp-answer-ui-mark-used); box-shadow: inset 0 1px var(--tp-answer-ui-paper-used); }
${root} .dist-count, ${root} .dist-range { text-align: right; }
${root} .dist-track { display: block; position: relative; margin-inline: 5px; }
${root} .dist-track > span { position: absolute; box-sizing: border-box; top: 50%; transform: translateY(-50%); }
${root} .dist-whiskers { height: 16px; border-inline: 2px solid currentColor; }
${root} .dist-whiskers::before { content: ''; position: absolute; inset: 50% 0 auto; border-top: 1px solid currentColor; }
${root} .dist-quartiles { height: 32px; background: color-mix(in srgb, var(--tp-answer-ui-mark-used) 24%, var(--tp-answer-ui-paper-used)); border: 1px solid currentColor; border-radius: 2px; }
${root} .dist-median { height: 36px; border-left: 3px solid currentColor; margin-left: -1.5px; box-shadow: 0 0 0 1px var(--tp-answer-ui-paper-used); }
${root} .dist-outlier { width: 8px; height: 8px; margin-left: -4px; border: 2px solid currentColor; border-radius: 50%; background: var(--tp-answer-ui-paper-used); }
${root} .dist-ends { padding-top: 4px; }
${root} .dist-ends > :only-child { margin-inline: auto; }
${root} .dist-stats { margin: 12px 0 8px; padding: 8px 12px; border-radius: var(--tp-answer-ui-radius-used); background: var(--tp-answer-ui-tint-used); }
${root} .dist-details { justify-content: flex-start; }
@media (forced-colors: active) {
  ${root} .dist-bar, ${root} .dist-quartiles { forced-color-adjust: none; background: Highlight; box-shadow: inset 0 1px Canvas; }
  ${root} .dist-median { forced-color-adjust: none; background: CanvasText; outline: 1px solid Canvas; }
}
`;
