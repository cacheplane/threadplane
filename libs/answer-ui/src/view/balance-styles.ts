const root = ".tp-answer-ui-view [data-primitive='balance']";

export const balanceStyles = `
${root} { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; min-width: 0; flex: 1 1 100%; container-type: inline-size; }
${root} [role='status'] { display: grid; gap: 4px; }
${root} [role='status'] b { font-size: 1.3em; line-height: 1.25; }
${root} [role='status'] span { color: var(--tp-answer-ui-muted-used); font-size: max(13px, 0.9em); }
${root} .balance-actions { display: flex; gap: 12px; align-items: end; flex-wrap: wrap; }
${root} label { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; padding: 0; min-width: 0; box-shadow: none; background: none; font-size: max(13px, 0.9em); }
${root} .balance-fields label { border-radius:0; }
${root} .balance-fields label:has(input[hidden]) { opacity:1; outline:none; box-shadow:none; }
${root} .balance-actions label { flex: 1 1 10em; }
${root} .balance-actions button { background: var(--tp-answer-ui-tint-used); color: inherit; }
${root} .balance-fields > div, ${root} .balance-fields > label {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 12px;
  padding-block: 8px; align-items: center; border-top: 1px solid var(--tp-answer-ui-line-used);
}
${root} .balance-fields > label, ${root} .balance-fields > div > span { font-weight: 600; font-size: inherit; grid-column: 1 / -1; }
${root} :is(input, select) { width: 100%; box-sizing: border-box; min-width: 0; min-height: 44px; font-size: max(16px, 1em); }
/* WebKit replaces the native menu's min-height with its intrinsic minimum. */
${root} select { height: max(44px, 2.75em); }
${root} input {
  padding: 6px 8px; border: 1px solid var(--tp-answer-ui-field-edge); border-radius: 6px;
  background: var(--tp-answer-ui-paper-used); color: inherit; font-family: inherit; text-align: end;
}
${root} input[aria-invalid] { outline: 2px solid var(--tp-answer-ui-bad-used); }
${root} .balance-fields b { display: grid; align-items: center; min-height: 44px; text-align: end; font-size: 1.2em; padding-inline: 8px; }
${root} .balance-fields [hidden] { display: none; }
@container (min-width: 27em) {
  ${root} .balance-fields > div { grid-template-columns: minmax(0, 1fr) minmax(0, 7em) minmax(0, 10em); }
  ${root} .balance-fields > div > span { grid-column: auto; }
  ${root} .balance-fields > label { grid-template-columns: minmax(0, 1fr) minmax(0, 10em); }
}
`;
