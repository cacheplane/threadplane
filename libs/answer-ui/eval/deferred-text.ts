import type { Frame, InputValue, ViewItem } from '../src/api';

export type Change = [node: number, code: InputValue];

function places(frame: Frame) {
  return frame.nodes.flatMap((node, n) => {
    if (node.type !== 'view') return [];
    const parents: ViewItem[] = [];
    return node.items.flatMap((p, i) => {
      parents.length = p.depth;
      parents.push(p);
      // Exclude captions of clickable boxes, drawings and collapsed details.
      if (parents.some(a => a.tag === 'details' || a.tag === 'svg' || (a.tag === 'box' && a.press))) return [];
      return [{ n, i, p }];
    });
  });
}

/** Confirm only an external readout that follows two distinct saved drafts.
 * At most two fields, three buttons, and sixteen short replays per block. */
export function deferredTextResults(
  first: Frame,
  idle: ReadonlySet<string>,
  replay: (changes: Change[]) => Frame | undefined
) {
  const live = places(first).filter(({ p }) => !p.disabled);
  const buttons = live.filter(({ p }) => p.tag === 'button' && p.press).slice(0, 3);
  if (!buttons.length) return 0;
  const fields = live.filter(({ n, i, p }) => p.tag === 'input' && p.type === 'text' &&
    p.change && idle.has(`${n}/${i}/${p.label ?? p.text ?? p.tag}`)).slice(0, 2);
  return fields.filter(({ n, i, p }) => {
    const words = ['Maple', 'Cedar', 'Birch'].filter(word => word !== p.text).slice(0, 2);
    if ((p.maxLength ?? 5) < 5) return false;
    const drafts = words.map(text => {
      const edit: Change = [n, { item: i, text }];
      const frame = replay([edit]);
      if (!frame) return;
      const items = places(frame);
      const field = items.find(item => item.n === n && item.i === i)?.p;
      if (field?.type !== 'text' || field.label !== p.label || field.text !== text || field.disabled) return;
      if (items.some(({ p }) => readout(p)?.includes(text))) return;
      return { edit, text, items };
    });
    return buttons.some(button => {
      const outputs = new Set<string>();
      return drafts.every((draft, index) => {
        if (!draft) return false;
        const press = draft.items.find(item => item.n === button.n && item.i === button.i)?.p;
        if (press?.tag !== 'button' || !press.press || press.disabled || press.text !== button.p.text) return false;
        const saved = replay([draft.edit, [button.n, button.i + 1]]);
        if (!saved) return false;
        const matches = places(saved).flatMap(({ n, i, p }) => {
          const value = readout(p);
          return value?.includes(draft.text)
            ? [JSON.stringify([n, i, p.tag, value.split(draft.text)])] : [];
        });
        // The same output at the same position must follow both values.
        if (index) return matches.some(key => outputs.has(key));
        for (const key of matches) outputs.add(key);
        return outputs.size > 0;
      });
    });
  }).length;
}

function readout(p: ViewItem) {
  return p.tag === 'text' || p.tag === 'metric' ? p.text : undefined;
}
