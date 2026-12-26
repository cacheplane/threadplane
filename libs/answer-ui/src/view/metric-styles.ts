/** The part of the default style sheet for the tone and the detail of a metric. It is placed inside `answerUiStyles`. */
export const metricStyles = `/* The sign of a tone, before the words in its color. It has their color and is as high as a letter. */
.tp-answer-ui-view svg.sign { display: inline-block; flex: none; width: 1em; height: 1em; margin-inline-end: 0.3em; vertical-align: -0.14em; fill: currentColor; fill-rule: evenodd; }
.tp-answer-ui-view .metric b > svg.sign { width: 0.6em; height: 0.6em; margin-inline-end: 0.22em; vertical-align: 0.08em; }
/* One quiet line under the value, at the same end as the value. */
.tp-answer-ui-view .metric > small { flex: 1 0 100%; margin-top: -8px; font-size: max(12px, 0.8125em); font-weight: 450; line-height: 1.35; text-align: end; overflow-wrap: break-word; }
/* Small words: a little darker than other quiet ones, so that they read on a card as well. On a colored card they have its color. */
.tp-answer-ui-view .metric > small[data-tone] { color: color-mix(in srgb, var(--tp-answer-ui-muted-used) 75%, var(--tp-answer-ui-ink-used)); }
.tp-answer-ui-view .metric:has(> small) > b { margin-inline-start: auto; }
/* A value of several words is no headline. It is smaller, also where a later rule sets the size of a supporting metric. */
.tp-answer-ui-view .metric b[data-long], .tp-answer-ui-view > [data-node]:has(.metric[data-primitive]) ~ [data-node] .metric[data-primitive] b[data-long] { margin-inline-start: auto; font-size: 1.3em; letter-spacing: -0.015em; text-align: end; text-wrap: balance; }
.tp-answer-ui-view .metric b[data-long='more'], .tp-answer-ui-view > [data-node]:has(.metric[data-primitive]) ~ [data-node] .metric[data-primitive] b[data-long='more'] { font-size: 1.05em; font-weight: 600; letter-spacing: 0; line-height: 1.3; }
`;
