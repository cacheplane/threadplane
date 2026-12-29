const root = '.tp-answer-ui-view .evidence';
export const evidenceStyles = `
${root} { display:grid; gap:12px; min-width:0; grid-template-columns:minmax(0,1fr); width:100%; overflow-wrap:anywhere; }
${root} > button { justify-self:start; }
${root} output:empty { display:none; }
${root} output { font-size:inherit; line-height:1.5; font-variant-numeric:tabular-nums; }
${root} .comparison { display:grid; grid-template-columns:max-content minmax(0,1fr) max-content; }
${root} .comparison input[type=range] { grid-column:2; min-width:0; }
${root} input[type=checkbox] { width:18px; height:18px; flex:none; accent-color:var(--tp-answer-ui-ink-used); }
${root} label { display:flex; min-width:0; gap:12px; align-items:center; }
${root} label span { white-space:pre-wrap; min-width:0; }
${root} del { color:var(--tp-answer-ui-muted-used); }
${root} ins { text-decoration:none; font-weight:600; }
${root} pre { margin:0; border-radius:var(--tp-answer-ui-radius-used); padding:12px 16px; background:var(--tp-answer-ui-tint-used); white-space:pre-wrap; overflow-wrap:anywhere; max-height:24rem; overflow:auto; }
${root} .captures { display:grid; gap:8px; grid-template-columns:minmax(0,1fr); }
${root} .captures > div { position:relative; }
${root} .overlay > div { grid-area:1/1; }
${root} img { display:block; width:100%; height:auto; border-radius:var(--tp-answer-ui-radius-used); }
${root} .captures span { position:absolute; z-index:1; box-shadow:inset 0 0 0 2px var(--tp-answer-ui-signal-used),0 0 0 1px white; outline:1px solid black; outline-offset:1px; }
`;
