// Both the parser's materialized rows and the readonly Markdown projection
// have this shape. Keep the original nodes for inline views and citations.
interface Inline {
  readonly text?: string;
  readonly alt?: string;
  readonly raw?: string;
  readonly type?: string;
  readonly children?: readonly Inline[];
}
interface MarkdownRow {
  readonly id: number;
  readonly isHeader: boolean;
  readonly children: readonly Inline[];
}
function text(node: Inline): string {
  return (
    node.text ?? node.alt ?? node.raw ?? node.children?.map(text).join('') ?? ''
  );
}

/**
 * One Markdown table, owned by its view. A server or a first paint can read
 * the native rows immediately. Connect on mount to load the same Pretable
 * model used in interactive answers, then dispose when the table leaves.
 */
export function createMarkdownTable<T extends MarkdownRow>() {
  let grid:
    | ReturnType<typeof import('./view/grid-rows.js').createGridRows<T>>
    | undefined;
  let latest: readonly T[] = [];
  let epoch = 0;

  function rows(next: readonly T[]) {
    latest = next;
    const head = next.filter((row) => row.isHeader);
    const body = next.filter((row) => !row.isHeader);
    if (!grid) return { head, body };
    const width = next.reduce((n, row) => Math.max(n, row.children.length), 1);
    const current = grid.update(
      body,
      width,
      body.map((row) => String(row.id))
    );
    return { head, body: current.map((row) => row.value) };
  }
  return {
    rows,
    /** Whether this mount successfully connected before it was disposed. */
    async connect() {
      const at = ++epoch;
      // A failed lazy download must leave the readable Markdown in place.
      const loaded = await import('./view/grid-rows.js').catch(() => undefined);
      if (!loaded || at !== epoch) return false;
      grid?.dispose();
      grid = loaded.createGridRows<T>((row, c) =>
        row.children[c] ? text(row.children[c]) : ''
      );
      rows(latest);
      return true;
    },
    dispose() {
      epoch++;
      grid?.dispose();
      grid = undefined;
      latest = [];
    },
  };
}
