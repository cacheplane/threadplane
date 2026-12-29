import type { Frame } from './api.js';
import type { AnswerUiControlKind } from './settings.js';

// A local investigation or host attachment keeps the entire block private.
export const privateFrame = (frame: Frame) =>
  frame.nodes.some(
    (node) =>
      node.type === 'view' &&
      node.items.some((item) =>
        ['lineage', 'traces', 'edits', 'regions', 'equation', 'unicode'].includes(item.tag)
      )
  );

/** Inspect a frame without copying any label, value or other display text. */
export function renderedControls(frame: Frame): AnswerUiControlKind[] {
  if (privateFrame(frame)) return [];
  const controls = new Set<AnswerUiControlKind>();
  for (const node of frame.nodes) {
    if (node.type === 'slider') controls.add('number');
    if (node.type === 'toggle') controls.add('toggle');
    if (node.type === 'select') controls.add('choice');
    if (node.type === 'button' && !node.disabled) controls.add('action');
    if (node.type !== 'view') continue;
    for (const item of node.items) {
      if (item.disabled) continue;
      // These controls belong to the renderer. Report the kinds supplied
      // by the initial view without reading local drafts or inferring edits.
      if (item.tag === 'motion') controls.add('scrub');
      if (item.tag === 'balance') {
        controls.add('number');
        if (item.solveFor === undefined) controls.add('choice');
      } else if (item.tag === 'solid') {
        controls.add('drag');
        controls.add('action');
      } else if (item.tag === 'slice') {
        controls.add('number');
        controls.add('drag');
        controls.add('action');
        controls.add('choice');
      } else if (item.tag === 'counterexample') {
        controls.add('choice');
        if (item.sample === undefined ? item.length !== 0 : item.sample.length > 0)
          controls.add('toggle');
      }
      if (item.drag || item.pointer) controls.add('drag');
      if (item.scrub) controls.add('scrub');
      if (item.press || item.keyboard)
        controls.add(item.pressed === undefined ? 'action' : 'toggle');
      if (!item.change) continue;
      if (item.tag === 'select' || item.tag === 'choice') controls.add('choice');
      else if (item.tag === 'steps' || item.type === 'checkbox') controls.add('toggle');
      else if (item.type === 'text') controls.add('text');
      else if (item.tag === 'input') controls.add('number');
      else if (item.tag === 'player') controls.add('scrub');
      else controls.add('drag');
    }
  }
  return [...controls];
}
