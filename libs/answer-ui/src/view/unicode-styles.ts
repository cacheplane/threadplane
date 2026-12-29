const root = '.tp-answer-ui-view .unicode';

export const unicodeStyles = `

${root}-forms {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ds-space-2, 8px);
}
${root}-forms button { min-width: 0; padding: 6px 4px; }
${root}-forms small { display: block; font-size: max(13px, 0.875em); font-weight: 450; }
${root} [role='status'] span { grid-column: 1 / -1; }
${root} [role='status'] [data-over], ${root} [role='status'] span:last-child {
  font-weight: 600; color: color-mix(in srgb, var(--tp-answer-ui-warn-used) 55%, var(--tp-answer-ui-ink-used));
}
${root} [role='status'] span:empty, ${root} .tokens[hidden] { display: none; }
${root} .tokens-row { max-height: 10em; overflow: auto; padding-inline: 2px; }
${root} .tokens-meaning { max-height: 12em; overflow: auto; }
${root} .tokens-meaning span {
  white-space: pre-wrap; font: 500 max(13px, 0.875em)/1.6 var(--tp-answer-ui-mono-used);
  direction: ltr; text-align: start;
}
@container (min-width: 32em) {
  ${root} [role='status'] { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
`;
