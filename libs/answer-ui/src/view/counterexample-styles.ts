const c = '.tp-answer-ui-view .counterexample';
export const counterexampleStyles = `${c} { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; width: 100%; }
${c}-controls { display: flex; flex-wrap: wrap; gap: 8px; }
${c}-controls label { display: flex; flex: 1 1 auto; flex-wrap: wrap; justify-content: space-between; padding: 8px 10px; font-size: max(13px, 0.875em); }
${c}-controls select { flex-grow: 1; }
${c} dl { display: grid; gap: 6px 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); margin: 6px 0 0; }
${c} :is(dt, dd) { margin: 0; padding-block: 6px; border-top: 1px solid var(--tp-answer-ui-line-used); }
${c} dd { font-weight: 550; text-align: end; }
${c} > button { justify-self: start; max-width: 100%; }
`;
