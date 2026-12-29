/** Offline rubric review. No scores, prompts or saved answers enter this check. */
import { isHeld, loadMatrix, type Thread } from './matrix.mts';

const controls = new Set([
  'input', 'number-field', 'text-field', 'slider', 'stepper', 'step-through',
  'checkbox', 'checklist', 'segmented-control', 'choice', 'button', 'player', 'steps', 'scrub',
]);

export function reviewExpectations(threads: Thread[]) {
  const expose = threads.every(thread => !isHeld(thread.id));
  const totals = { turns: 0, conflicts: 0, ambiguous: 0 };
  const details: { id: string; turn: number; reasons: string[] }[] = [];
  // An identical last question can legitimately depend on different earlier turns.
  const histories = new Map<string, Set<string>>();
  const rows = threads.flatMap(({ id, turns }) => {
    const history: string[] = [];
    return turns.map(({ say, ideal }, i) => {
      history.push(say.trim());
      const key = JSON.stringify(history);
      const targets = histories.get(key) ?? new Set<string>();
      targets.add(JSON.stringify([ideal.format, ideal.exactText, !!ideal.interactions.length]));
      histories.set(key, targets);
      return { id, turn: i + 1, ideal, targets };
    });
  });
  for (const { id, turn, ideal, targets } of rows) {
    totals.turns++;
    const reasons: string[] = [];
    const { format, interactions, exactText, maxCharacters, elements } = ideal;
    if (format === 'prose' && interactions.length) reasons.push('prose-requires-edit');
    if (exactText !== undefined) {
      if (format === 'block' && exactText) reasons.push('block-requires-prose');
      if (exactText.trim() !== exactText || (maxCharacters !== undefined && Array.from(exactText).length > maxCharacters))
        reasons.push('impossible-literal');
    }
    const conflict = reasons.length > 0;
    if (targets.size > 1) reasons.push('different-targets-for-same-history');
    if (format !== 'prose' && !interactions.length && elements.some(e => controls.has(e.kind)))
      reasons.push('control-without-edit-check');
    if (!reasons.length) continue;
    if (conflict) totals.conflicts++;
    else totals.ambiguous++;
    if (expose) details.push({ id, turn, reasons });
  }
  return { ...totals, ...(expose && { details }) };
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const part = process.argv[2] ?? 'open';
  if (!['open', 'held'].includes(part) || process.argv.length > 3) throw Error('Expected open or held');
  const threads = loadMatrix().filter(t => isHeld(t.id) === (part === 'held'));
  console.log(JSON.stringify(reviewExpectations(threads), null, 2));
}
