import {
  createColumnHelper,
  createLocalRowModel,
  type CreateLocalRowModelOptions,
} from '@pretable/core';

type Key = string | number;
type Row<T> = { id: Key; value: T };

function modelFor<T>(width: number, text: (row: T, column: number) => string) {
  const helper = createColumnHelper<Row<T>>();
  const column = (c: number) =>
    helper.accessor(String(c), (row: Row<T>) => text(row.value, c), {
      type: 'text',
    });
  const columns = [
    column(0),
    ...Array.from({ length: width - 1 }, (_, i) => column(i + 1)),
  ] as const;
  return createLocalRowModel({
    rows: [],
    // Pretable checks a fixed tuple. Here every column has the same row
    // type, but only the incoming frame knows the width of the tuple.
    columns: columns as CreateLocalRowModelOptions<
      typeof columns,
      Key
    >['columns'],
    getRowId: (row: Row<T>) => row.id,
  });
}

/**
 * Each accepted frame is already a batch. Append, patch and trim in one
 * Pretable transaction. Only an insertion or reorder needs a new source
 * order. The renderer consumes the committed snapshot in either case.
 */
export function createGridRows<T>(
  text: (row: T, column: number) => string,
  same: (a: T, b: T) => boolean = Object.is
) {
  let model: ReturnType<typeof modelFor<T>> | undefined;
  return {
    update(
      rows: readonly T[],
      width: number,
      keys?: readonly string[]
    ): readonly Row<T>[] {
      if (!model || model.getColumns().length !== Math.max(1, width)) {
        model?.dispose();
        model = modelFor(width, text);
      }
      const previous = model.getState().snapshot;
      const ids = new Set<Key>();
      const next = rows.map((value, i) => {
        // Repeated labels in a chart or an unnamed board are positional.
        // A position is a number, distinct from any explicit string key.
        const key = keys?.[i];
        const id = key === undefined || key === '' || ids.has(key) ? i : key;
        ids.add(id);
        return { id, value };
      });
      const add: Row<T>[] = [];
      const update: { id: Key; changes: { value: T } }[] = [];
      const remove: Key[] = [];
      let last = -1;
      let reorder = false;
      for (const row of next) {
        const at = previous.dataIndexOf({ kind: 'data', rowId: row.id });
        if (at < 0) {
          add.push(row);
          continue;
        }
        if (at < last || add.length) {
          reorder = true;
          break;
        }
        last = at;
        const prior = previous.dataRowAt(at);
        if (prior && !same(prior.row.value, row.value))
          update.push({ id: row.id, changes: { value: row.value } });
      }
      if (reorder) model.setRows(next);
      else {
        if (previous.visibleDataRowCount > next.length - add.length) {
          for (let i = 0; i < previous.visibleDataRowCount; i++) {
            const old = previous.dataRowAt(i);
            if (old && !ids.has(old.rowId)) remove.push(old.rowId);
          }
        }
        if (add.length || update.length || remove.length)
          model.applyTransaction({ add, update, remove });
      }
      const current = model.getState().snapshot;
      return current
        .range(0, current.visibleRowCount)
        .flatMap((entry) => (entry.kind === 'data' ? [entry.row] : []));
    },
    dispose() {
      model?.dispose();
      model = undefined;
    },
  };
}

type Values = readonly string[];
const textRows = () =>
  createGridRows<Values>(
    (row, c) => row[c] ?? '',
    (a, b) => a.length === b.length && a.every((text, i) => text === b[i])
  );
// The model has no subscriptions, timers or references back to the page.
const tables = new WeakMap<
  HTMLElement,
  {
    grid: ReturnType<typeof textRows>;
    elements: Map<Key, HTMLElement>;
  }
>();

/** Leave a focused row in the document, moving the others around it. */
function arrange(parent: HTMLElement, rows: HTMLElement[]) {
  const active = parent.ownerDocument.activeElement;
  const held =
    active && parent.contains(active)
      ? active
      : parent.ownerDocument.getSelection()?.anchorNode;
  const stop = held ? rows.findIndex((row) => row.contains(held)) : -1;
  let next = parent.firstElementChild;
  for (let i = 0; i < (stop < 0 ? rows.length : stop); i++) {
    if (rows[i] !== next) parent.insertBefore(rows[i], next);
    next = rows[i].nextElementSibling;
  }
  if (stop < 0) return;
  let after: HTMLElement | null = null;
  for (let i = rows.length - 1; i > stop; i--) {
    if (
      rows[i].parentElement !== parent ||
      rows[i].nextElementSibling !== after
    )
      parent.insertBefore(rows[i], after);
    after = rows[i];
  }
}

/** Reconcile the native rows of a table or board, keyed by Pretable row ID. */
export function drawRows<E extends HTMLElement>(
  parent: HTMLElement,
  rows: readonly Values[],
  keys: readonly string[] | undefined,
  make: () => E,
  draw: (el: E, values: Values, index: number) => void
): E[] {
  let state = tables.get(parent);
  if (!state) {
    state = { grid: textRows(), elements: new Map() };
    tables.set(parent, state);
  }
  const width = rows.reduce((n, row) => Math.max(n, row.length), 1);
  const current = state.grid.update(rows, width, keys);
  const prior = state.elements;
  const elements = new Map<Key, HTMLElement>();
  const ordered = current.map(({ id, value }, i) => {
    const el = (prior.get(id) as E | undefined) ?? make();
    elements.set(id, el);
    draw(el, value, i);
    return el;
  });
  for (const [id, el] of prior) if (!elements.has(id)) el.remove();
  state.elements = elements;
  arrange(parent, ordered);
  return ordered;
}
