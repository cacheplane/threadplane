import { provideAgent } from '@threadplane/angular';
import type { AgentSession } from '@threadplane/core';
import { createElement, useLayoutEffect, useRef, useState } from 'react';
import { useApplication } from '../galleries/application';
import { TripTranscript } from './guide-composition-angular';

export default function AngularMessages({
  session,
}: {
  session: AgentSession;
}) {
  const [providers] = useState(() =>
    provideAgent({ createSession: async () => session })
  );
  const app = useApplication(providers);
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !container.current) return;
    const host = document.createElement('trip-transcript');
    container.current.appendChild(host);
    const ref = app.bootstrap(TripTranscript, host);
    return () => {
      ref.destroy();
      host.remove();
    };
  }, [app]);
  return createElement('div', { className: 'native angular', ref: container });
}
