const root = ".tp-answer-ui-view [data-primitive='motion']";

export const motionGraphStyles = `

${root} .motion-plots {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ds-space-4, 16px);
  padding-top: var(--ds-space-3, 12px); border-top: 1px solid var(--tp-answer-ui-line-used);
}
@container (min-width: 30em) {
  ${root} [role='status'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (min-width: 38em) {
  ${root} .motion-plots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;
