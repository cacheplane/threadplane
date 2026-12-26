/** The part of the default style sheet for disclosures. It is placed inside `answerUiStyles`. */
export const detailsStyles = `/* A disclosure. What is in it is laid out as in a stack. */
.tp-answer-ui-view [data-primitive='details'] { min-width: 0; margin: 0; box-sizing: border-box; font-size: inherit; border: 1px solid var(--tp-answer-ui-line-used); border-radius: 12px; }
.tp-answer-ui-view [data-primitive='details'] > summary { padding: 11px 14px; font-weight: 600; border-radius: 11px; }
.tp-answer-ui-view [data-primitive='details'] > div { display: flex; flex-direction: column; gap: 12px; padding: 2px 14px 14px; }
.tp-answer-ui-view [data-primitive='details'] > div:empty { display: none; }
.tp-answer-ui-view [data-primitive='details'] [data-primitive='table'] table { width: 100%; }
.tp-answer-ui-view [data-primitive='row'] > [data-primitive='details'] { flex: 1 1 100%; }
`;
