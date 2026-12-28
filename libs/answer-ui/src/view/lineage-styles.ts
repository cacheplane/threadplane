const root = ".tp-answer-ui-view [data-primitive='lineage']";

export const lineageStyles = `
${root}, ${root} :is(.lineage-result, .lineage-editor, .lineage-detail) {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0;
}
${root} { flex: 1 1 100%; container-type: inline-size; }
${root} :is(.lineage-head, .lineage-actions, .lineage-totals) {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px;
}
${root} :is(.lineage-head, .lineage-totals) { justify-content: space-between; }
${root} .lineage-head:has(b:empty) { justify-content: flex-end; }
${root} .lineage-head b:empty { display: none; }
${root} .lineage-totals { color: var(--tp-answer-ui-muted-used); }
${root} .lineage-totals b { margin-inline-start: 6px; color: var(--tp-answer-ui-ink-used); font-size: 1.35em; line-height: 1.2; }
${root} .lineage-totals span:last-child b { font-size: 1.7em; }
${root} :is(.lineage-head, .lineage-actions) button { padding-inline: 12px; font-size: max(14px, 0.94em); }
${root} button.lineage-secondary { color: inherit; background: var(--tp-answer-ui-tint-used); }
${root} :is(.lineage-columns, .lineage-inputs, .lineage-trace) {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-items: start;
}
${root} .lineage-columns { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 8px; }
${root} label { display: grid; grid-template-columns: minmax(0, 1fr); background: none; padding: 0; box-shadow: none; gap: 4px; }
${root} select { width: 100%; box-sizing: border-box; min-width: 0; font-size: 16px; }
${root} textarea { tab-size: 10; }
${root} :is(.lineage-help, .lineage-head, .lineage-columns, .table-title) { font-size: max(13px, 0.9em); }
${root} .lineage-help { color: var(--tp-answer-ui-muted-used); }
${root} .table-title { font-weight: 500; }
${root} .sheet { max-height: 22em; overflow: auto; }
${root} table { width: 100%; }
${root} :is(th, td) { white-space: pre-wrap; }
${root} [hidden], ${root} [role='alert']:empty { display: none; }
@container (min-width: 34em) {
  ${root} .lineage-inputs { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
}
@container (min-width: 40em) {
  ${root} .lineage-trace:has(.lineage-detail:not([hidden])) { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 20px; }
}
`;
