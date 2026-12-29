import type { ViewItem } from '../src/api';

/** What an edited control shows beyond its selected value. */
export function controlOutput(item: ViewItem) {
  switch (item.tag) {
    case 'input':
    case 'select':
    case 'choice':
      return item.tag;
    case 'player':
      return { caption: item.captions?.[item.step ?? 0] ?? '' };
    case 'table':
      // Row selection moves the highlight. A result can appear in a cell.
      return { head: item.head, rows: item.rows, tones: item.tones };
    default:
      return item;
  }
}
