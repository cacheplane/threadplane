// The four colors with a meaning come from the theme. Each has a color of its
// own for a page whose style sheet does not have them yet.
const meanings = { good: '#1a7f4b', warn: '#b25e00', bad: '#c62f2f', info: '#2563c9' };
const used = (name: string) => `var(--tp-answer-ui-${name}-used)`;
const paints: Record<string, string> = {
  ink: used('ink'),
  muted: used('muted'),
  signal: used('mark'),
  // The tint of the page is too pale for a line.
  tint: `color-mix(in srgb, ${used('ink')} 22%, ${used('paper')})`,
  paper: used('paper'),
  ...Object.fromEntries(Object.keys(meanings).map((name) => [name, `var(--cells-${name})`])),
};
const mono = `ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace`;
const c = '.tp-answer-ui-view .cells';
// Above the rule for a button that is switched off, which a cell that is one must not look like.
const grid = `${c} .cells-grid`;
const cell = `${grid} .cell`;
const small = 'font-size: max(12px, 0.75em); line-height: 1.3';
const off = `:is(:disabled, [aria-disabled='true'])`;
/** Small words on a wash of color, where the muted color alone is too pale to read. */
const quiet = `color-mix(in srgb, ${used('muted')} 65%, ${used('ink')})`;

/** The part of the default style sheet that cells use. It goes inside `answerUiStyles`, after the rules for buttons. */
export const cellsStyles = `${c} {
  ${Object.entries(meanings)
    .map(([name, color]) => `--cells-${name}: var(--tp-answer-ui-${name}-used, ${color});`)
    .join(' ')}
  width: 100%; min-width: 0; margin: 0; box-sizing: border-box;
}
${c} [hidden] { display: none; }
${c}-head { margin-bottom: 8px; font-weight: 600; overflow-wrap: break-word; }
/* The page places every part, for the width there is. Nothing is wider than the grid. */
${c}-grid { position: relative; }
${c}-grid :is(.cell, .cells-name, .cells-none, .cells-num, .cells-span, .cells-pointer) { position: absolute; }
${c}-probe { position: absolute; visibility: hidden; pointer-events: none; }
/* Equal cells that share their edges, as the cells of an array do. */
${cell} {
  --fill: ${used('paper')}; box-sizing: border-box; display: grid; align-content: center; justify-items: center;
  width: calc(var(--cw, 28) * 1px); height: calc(var(--ch, 30) * 1px); min-width: 0; min-height: 0; margin: 0; padding: 0 1px;
  border: 1px solid ${used('muted')}; border-radius: 0; font: inherit; font-weight: 400; text-align: center; white-space: nowrap;
  color: ${used('ink')}; background: color-mix(in srgb, ${used('ink')} var(--lift, 0%), var(--fill));
  box-shadow: inset 0 0 0 var(--ring, 0px) ${used('ink')}, inset 0 calc(var(--bar, 0px) * -1) 0 var(--paint, transparent);
}
/* What a cell and a number measure by themselves. */
${grid} .cells-probe :is(.cell, .cells-num) { position: static; width: max-content; height: auto; transform: none; }
${grid} .cells-probe .cells-num { display: block; }
${grid} .cells-probe .cell { padding-block: 6px; }
${cell}[data-start] { border-top-left-radius: 5px; border-bottom-left-radius: 5px; }
${cell}[data-end] { border-top-right-radius: 5px; border-bottom-right-radius: 5px; }
${c} :is(.cell-value, .cell-caption) { display: block; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
${c} .cell-value { font: 500 calc(max(14px, 0.9375em) * var(--shrink, 1))/1.25 ${mono}; }
${c} .cell-value:empty::before { content: '\\00a0'; }
${c} .cell-caption { ${small}; color: ${quiet}; }
${c} .cell-said { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* Faint: what is discarded or was visited. Its value stays readable. */
${cell}[data-dim] { --fill: color-mix(in srgb, ${used('ink')} 5%, ${used('paper')}); color: ${used('muted')}; }
/* Hatched: padding, or a cell that is not used. */
${cell}[data-hatch] { background-image: repeating-linear-gradient(135deg, transparent 0 4px, color-mix(in srgb, ${used('muted')} 42%, transparent) 4px 5.5px); }
${Object.entries(paints)
  .map(([name, color]) => `${c} [data-paint='${name}'] { --paint: ${color}; }\n${c} [data-wash='${name}'] { --wash: ${color}; }`)
  .join('\n')}
/* The cells under a span of a color have a wash of it. A cell with a color of its own has more of it, and a line below, so that the color is not all there is to see. */
${cell}[data-wash] { --fill: color-mix(in srgb, var(--wash) 13%, ${used('paper')}); }
${cell}[data-paint] { --fill: color-mix(in srgb, var(--paint) 18%, ${used('paper')}); --bar: 3px; }
/* The cell to look at: a heavy frame and heavy figures. */
${cell}[data-mark] { --ring: 1px; z-index: 1; border-color: ${used('ink')}; }
${cell}[data-mark] .cell-value { font-weight: 700; }
${cell}:is(button) { cursor: pointer; }
${cell}:is(button):active { transform: none; }
${cell}:focus-visible { z-index: 2; outline-offset: -3px; }
${cell}${off} { cursor: default; }
${c}-name { ${small}; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${c}-none { display: grid; place-items: center; height: calc(var(--ch, 30) * 1px); padding-inline: 12px; box-sizing: border-box; border: 1px dashed ${used('muted')}; border-radius: 5px; ${small}; color: ${used('muted')}; }
${c}-num { transform: translateX(-50%); ${small}; color: ${used('muted')}; white-space: nowrap; }
/* A bracket over its cells, in the color of the span, and its name over that. An end that goes on to another line is open. */
${c}-span { color: var(--paint, ${used('ink')}); }
${c}-span i { position: absolute; inset: auto 0 1px; height: 5px; box-sizing: border-box; border: 2px solid currentColor; border-bottom: 0; border-radius: 3px 3px 0 0; }
${c}-span[data-open='1'] i, ${c}-span[data-open='3'] i { border-left: 0; border-top-left-radius: 0; }
${c}-span[data-open='2'] i, ${c}-span[data-open='3'] i { border-right: 0; border-top-right-radius: 0; }
${c}-span-name { position: absolute; top: 0; box-sizing: border-box; padding-inline: 2px; ${small}; font-weight: 600; color: ${used('ink')}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* An arrow up to its cell, in the color of the pointer, and its name under that. A name in the way of a stem covers it. */
${c}-pointer { width: 0; height: 0; color: var(--paint, ${used('ink')}); }
${c}-pointer i { position: absolute; left: -0.75px; top: 3px; width: 1.5px; background: currentColor; }
${c}-pointer i::before { content: ''; position: absolute; left: 50%; top: -2px; margin-left: -4.5px; border: 4.5px solid transparent; border-top: 0; border-bottom: 7px solid currentColor; }
${c}-pointer b { position: absolute; z-index: 1; box-sizing: border-box; padding-inline: 2px; border-radius: 3px; ${small}; font-weight: 600; color: ${used('ink')}; background: ${used('paper')}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${c}-pointer[data-more] i { display: none; }
@media (hover: hover) {
  ${cell}:is(button):not(${off}):hover { --lift: 9%; }
}
/* Colors a person picked for all pages take the washes away. Frames, stripes and arrows stay. */
@media (forced-colors: active) {
  ${cell}[data-mark] { outline: 2px solid Highlight; outline-offset: -3px; }
  ${cell}[data-paint] { border-bottom-width: 3px; }
  ${cell}[data-dim] { color: GrayText; }
  ${cell}[data-hatch] { forced-color-adjust: none; color: CanvasText; border-color: CanvasText; background: repeating-linear-gradient(135deg, Canvas 0 4px, GrayText 4px 5.5px); }
  ${c}-pointer { forced-color-adjust: none; color: CanvasText; }
  ${c}-pointer b { color: CanvasText; background: Canvas; }
  ${c}-span-name, ${c}-num, ${c}-none, ${c} .cell-caption { color: CanvasText; }
}
@media (prefers-reduced-motion: no-preference) {
  ${c}-pointer, ${c}-span { transition: left 0.2s ease-out, top 0.2s ease-out, width 0.2s ease-out; }
  ${c}-pointer :is(i, b), ${c}-span-name { transition: left 0.2s ease-out, top 0.2s ease-out, height 0.2s ease-out; }
}
`;
