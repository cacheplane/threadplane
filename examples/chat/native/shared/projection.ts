import type { Thread } from '@langchain/langgraph-sdk';
import type { ThreadRow } from './contracts.js';

export function projectThread(thread: Thread): ThreadRow {
  const title = thread.metadata?.['title'];
  const rank = thread.metadata?.['pinnedOrder'];
  const projectId = thread.metadata?.['projectId'];
  const updatedAt =
    typeof thread.updated_at === 'string' ? Date.parse(thread.updated_at) : NaN;
  return Object.freeze({
    id: thread.thread_id,
    title:
      typeof title === 'string' && title.trim() ? title.trim() : 'Untitled',
    ...(typeof projectId === 'string' && projectId.trim() ? { projectId } : {}),
    ...(thread.metadata?.['archived'] === true ? { archived: true } : {}),
    ...(thread.metadata?.['pinned'] === true ? { pinned: true } : {}),
    ...(typeof rank === 'number' && Number.isFinite(rank)
      ? { pinnedOrder: rank }
      : {}),
    ...(Number.isFinite(updatedAt) ? { updatedAt } : {}),
  });
}

export function projectThreads(
  threads: readonly Thread[]
): readonly ThreadRow[] {
  return Object.freeze(threads.map(projectThread));
}

export function filterLoadedTitles(
  rows: readonly ThreadRow[],
  query: string
): readonly ThreadRow[] {
  const search = query.trim().toLowerCase();
  return Object.freeze(
    rows.filter((row) => row.title.toLowerCase().includes(search))
  );
}

/** The palette searches the loaded directory independently of the inline filter. */
export function conversationSearchResults(
  rows: readonly ThreadRow[],
  query: string,
  names?: ReadonlyMap<string, string>
) {
  const titled = rows.map((row) => ({ ...row, title: row.title || row.id }));
  const matches = query.trim()
    ? filterLoadedTitles(titled, query).slice(0, 50)
    : titled
        .filter((row) => !row.archived)
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
        .slice(0, 5);
  const date = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  });
  return matches.map((row) => ({
    id: row.id,
    title: row.title,
    subtitle: [
      row.projectId && (names?.get(row.projectId) ?? row.projectId),
      row.archived && 'Archived',
    ]
      .filter(Boolean)
      .join(' · '),
    archived: row.archived,
    dateLabel:
      row.updatedAt != null && Number.isFinite(row.updatedAt)
        ? date.format(row.updatedAt)
        : undefined,
  }));
}

// Active application view only. Stable ties retain the supplied loaded order;
// archived views continue to consume their original supplied order.
export function orderActiveThreads(
  rows: readonly ThreadRow[]
): readonly ThreadRow[] {
  const rank = (row: ThreadRow) =>
    typeof row.pinnedOrder === 'number' && Number.isFinite(row.pinnedOrder)
      ? row.pinnedOrder
      : Infinity;
  return Object.freeze(
    rows
      .filter((row) => row.archived !== true)
      .sort((a, b) => {
        if ((a.pinned === true) !== (b.pinned === true))
          return a.pinned === true ? -1 : 1;
        if (a.pinned !== true) return 0;
        const left = rank(a),
          right = rank(b);
        return left === right ? 0 : left < right ? -1 : 1;
      })
  );
}
