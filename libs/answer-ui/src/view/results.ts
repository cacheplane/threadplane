import type { Frame } from '../api.js';
import { emptyBoxLabel, rowsOf } from './part.js';
import { describePart, partResults } from './parts.js';
import { toneName } from './sign.js';

/** More than this is not a result any more, and takes long to hear. */
const longest = 200;

/** What a frame says in words, outside its controls, drawings and tables. */
function lines({ nodes }: Frame): string[] {
  const all: string[] = [];
  const say = (...words: (string | undefined)[]) => {
    const line = words.filter((word) => word?.trim()).join(': ');
    if (line) all.push(line);
  };
  for (const node of nodes) {
    if (node.type === 'metric') say(node.label, node.value);
    else if (node.type === 'text') say(node.value);
    else if (node.type === 'view') {
      // The words on a card one can press are its name, and those in a drawing
      // go with a shape that has one.
      let inside = Infinity;
      for (const [i, p] of node.items.entries()) {
        if (p.depth <= inside) inside = Infinity;
        if (inside < Infinity) continue;
        if (p.tag === 'svg' || (p.tag === 'box' && p.press)) inside = p.depth;
        else if (p.tag === 'box') say(emptyBoxLabel(node.items, i));
        else if (p.tag === 'metric')
          // What the color of its value says, in a word, and the line under it.
          say(p.label, p.tone ? `${p.text} (${toneName(p.tone)})` : p.text, p.detail);
        else if (p.tag === 'note') say(p.label, p.text);
        else if (p.tag === 'text' || p.tag === 'badge') say(p.text);
        else if (p.tag === 'facts')
          for (const [name, value] of rowsOf(p)) say(name, value);
        // A meter says its value, and a formula each of its lines. The other
        // parts are pictures and lists, which say what changed themselves.
        else if (p.tag === 'meter') say(describePart(p)?.split('. ')[0]);
        else if (p.tag === 'formula')
          for (const line of (describePart(p) ?? '').split('\n')) say(line);
        // What the page worked out is a result too: the sum of arrows, the
        // angle between needles, and what is left of a runway.
        else for (const line of partResults(p)) say(line);
      }
    }
  }
  return all;
}

/** The results that are not the same as before, in their order. */
export function newResults(before: Frame, after: Frame): string {
  const old = new Set(lines(before));
  let text = '';
  for (const line of lines(after)) {
    if (old.has(line)) continue;
    const next = text ? text + '. ' + line : line;
    if (next.length > longest) return text || line.slice(0, longest);
    text = next;
  }
  return text;
}
