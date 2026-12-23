import type { Frame } from './protocol';

// Review hints only. A legitimate answer can be explaining JavaScript.
export function outputWarning(frame: Frame) {
  for (const [index, node] of frame.nodes.entries()) {
    if (node.type !== 'view') continue;
    for (const { text } of node.items) {
      if (!text) continue;
      const bad = /\b(NaN|Infinity|undefined)\b/.exec(text);
      if (bad)
        return (
          'Component ' +
          (index + 1) +
          ' shows ' +
          bad[0] +
          '. Check zero values and input limits.'
        );
      if (/["']\s*\+\s*[\w(]|\.toFixed\(/.test(text))
        return (
          'Component ' +
          (index + 1) +
          ' appears to show code as text. Check the JSX braces.'
        );
    }
  }
  return undefined;
}
