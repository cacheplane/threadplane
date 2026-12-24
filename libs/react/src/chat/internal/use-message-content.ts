'use client';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { AgentSnapshot, Message } from '@threadplane/core';
import {
  createMessageContent,
  type MessageContent,
  type MessageContentOptions,
  type MessageRow,
} from '@threadplane/content/messages';

const released = new WeakSet<MessageContent>();

/**
 * Rows for `snapshot`. An app-passed `content` is only projected through, never
 * disposed. Without one, the hook owns one projection per `session`: created
 * during render (pure), disposed in effect cleanup, and replaced when a
 * StrictMode remount finds it already disposed.
 *
 * `accepts` authorizes interactive blocks in the owned projection only. It is
 * read through a ref on every projection, so a new function never rebuilds
 * the projection, and its answer may change for a message already shown.
 *
 * Without `parts` the owned projection loads the block tracker on first use
 * and reports its arrival; the first render of an authorized message is then
 * the same in every process. `parts` is read when the projection is created
 * and gives it the blocks from the first render.
 */
export function useMessageContent(
  snapshot: AgentSnapshot,
  session: object,
  content?: MessageContent,
  accepts?: (message: Message) => boolean,
  parts?: MessageContentOptions['parts']
): readonly MessageRow[] {
  const latest = useRef(accepts);
  // project() below asks during this render, so the ref must be current now.
  latest.current = accepts;
  const [revision, setRevision] = useState(0);
  // `revision` recreates the owner after a StrictMode remount. Owners created by
  // discarded renders are only garbage-collected; that is harmless because
  // Markdown owners hold no timers or listeners.
  const source = useMemo(
    () =>
      content ??
      createMessageContent({
        interactive: (message) => latest.current?.(message) ?? false,
        ...(parts ? { parts } : {}),
      }),
    // `parts` is not listed: it belongs to a projection for its whole life.
    [content, session, revision]
  );
  useEffect(() => {
    if (source === content) return;
    if (released.has(source)) {
      setRevision((value) => value + 1);
      return;
    }
    return () => {
      released.add(source);
      source.dispose();
    };
  }, [source, content]);
  // project() disposes removed messages' owners during render; safe because it
  // is idempotent per snapshot.
  const rows = source.project(snapshot);
  // The code that tracks interactive blocks loads the first time an
  // authorized message needs it. Rows that waited for it change without a new
  // snapshot, so the projection says when to render again.
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const unsubscribe = source.subscribe?.(refresh);
    // It may have arrived between this render and this effect.
    if (unsubscribe && source.project(snapshot) !== rows) refresh();
    return unsubscribe;
  }, [source, snapshot, rows]);
  return rows;
}
