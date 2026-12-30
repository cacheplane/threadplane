import { useEffect, useState } from 'react';
import type { AgentSession } from '@threadplane/core';
import {
  createMessageContent,
  type MessageRow,
} from '@threadplane/content/messages';

export function observeRows(
  session: AgentSession,
  publish: (rows: readonly MessageRow[]) => void
) {
  const content = createMessageContent();
  const update = () => publish(content.project(session.getSnapshot()));
  const release = session.subscribe(update);
  update();
  return () => {
    release();
    content.dispose();
  };
}

export function useMessageRows(session: AgentSession) {
  const [rows, setRows] = useState<readonly MessageRow[]>([]);
  useEffect(() => observeRows(session, setRows), [session]);
  return rows;
}
