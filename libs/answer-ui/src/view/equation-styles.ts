const eq = '.tp-answer-ui-view .equation';
export const equationStyles = `${eq} { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; width: 100%; }
${eq}-original, ${eq} input[type='text'], ${eq}-example bdi { font-family: var(--tp-answer-ui-mono-used); }
${eq}-original { font-size: 1.125em; }
${eq} [role='status'] { text-wrap: pretty; }
${eq}[data-check='open'] [role='status'] { color: var(--tp-answer-ui-muted-used); }
${eq}[data-check='same'] [role='status'] { font-weight: 550; color: color-mix(in srgb, var(--tp-answer-ui-good-used) 55%, var(--tp-answer-ui-ink-used)); }
${eq} button { justify-self: start; max-width: 100%; }
${eq}-example:empty { display: none; }
${eq}-example > div { display: flex; gap: 0 1em; flex-wrap: wrap; justify-content: space-between; border-top: 1px solid var(--tp-answer-ui-line-used); padding-block: 6px; }
${eq}-example bdi { min-width: 0; }
`;
