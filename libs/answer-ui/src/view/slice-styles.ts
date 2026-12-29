const cut = '.tp-answer-ui-view .slice';
const color = (name: string) => 'var(--tp-answer-ui-' + name + '-used)';
export const sliceStyles = `${cut} { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; width: 100%; min-width: 0; container-type: inline-size; }
${cut}-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
${cut}-pair figcaption { justify-content: center; text-align: center; font-size: max(13px, 0.9em); margin-block: 0 4px; }
${cut}-view { display: block; width: 100%; max-width: 240px; margin-inline: auto; stroke-linejoin: round; }
${cut}-frame { fill: none; stroke: ${color('muted')}; stroke-width: 1.2; stroke-dasharray: 4 4; }
${cut}-face { stroke: currentColor; stroke-width: 1.4; fill: color-mix(in srgb, currentColor var(--shade), ${color('paper')}); }
${cut}-view[tabindex="0"] { touch-action: pinch-zoom; cursor: grab; user-select: none; }
${cut}-view[tabindex="0"]:active { cursor: grabbing; }
${cut}-orbit { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px; }
${cut}-orbit button { flex: none; max-width: 100%; padding: 4px 6px; color: inherit; background: ${color('tint')}; font-size: max(13px, 0.875em); }
${cut}-orbit button:not(:last-child) { width: 44px; padding: 0; font-size: 1.3em; }
${cut}-section { stroke: currentColor; stroke-width: 2; fill: color-mix(in srgb, ${color('mark')} 64%, ${color('paper')}); }
${cut}-vertex { fill: currentColor; stroke: ${color('paper')}; stroke-width: 1; }
${cut} label { gap: 0 8px; padding-block: 8px 4px; }
${cut} label b { font-size: 1.125em; }
${cut}-presets { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 4px; }
${cut}-presets button { min-width: 0; padding: 4px 0; border-radius: 6px; }
${cut} [role='status'] { text-wrap: pretty; }
@container (max-width: 380px) {
  ${cut}-presets { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@media (forced-colors: active) {
  ${cut}-view { forced-color-adjust: none; color: CanvasText; }
  ${cut}-face { fill: Canvas; }
  ${cut}-frame { stroke: GrayText; }
  ${cut}-section { fill: Highlight; }
}
`;
