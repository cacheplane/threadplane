import { lazy, Suspense, useEffect, useState } from 'react';
import { createFakeAgentSession } from '@threadplane/core/testing';
import {
  Chat,
  ask,
  createClientTools,
  type MessageGenerativeUi,
} from '@threadplane/react/chat';
import { A2uiMessageSurfaces, a2uiBasicCatalog } from '@threadplane/react/a2ui';
import type {
  ReactRenderRegistry,
  RenderViewProps,
} from '@threadplane/react/render';
import type { FunctionTool } from '@threadplane/core/tools';
import {
  messageConfig,
  question,
  showResults,
  toolConfig,
} from './guide-rich-data';

const AngularGuide = lazy(() => import('./guide-rich-angular'));

function Fare({ props }: RenderViewProps) {
  const [seats, setSeats] = useState(3);
  const price = props['price'];
  if (typeof price !== 'number') return null;
  return (
    <section className="trip-fare">
      <span>Airport shuttle · ${price} per seat</span>
      <output>${seats * price}</output>
      <label>
        Seats · {seats}
        <input
          type="range"
          min={2}
          max={8}
          value={seats}
          onChange={(event) => setSeats(event.currentTarget.valueAsNumber)}
        />
      </label>
    </section>
  );
}

const custom: ReactRenderRegistry = {
  ...a2uiBasicCatalog(),
  Text: ({ props }) => (
    <strong className="trip-party">{String(props['text'] ?? '')}</strong>
  ),
};

const formats: Record<string, MessageGenerativeUi> = {
  render: { registry: { Fare } },
  custom: {
    renderA2ui: (content) => (
      <A2uiMessageSurfaces content={content} catalog={custom} />
    ),
  },
  basic: { renderA2ui: (content) => <A2uiMessageSurfaces content={content} /> },
};

const browserZone: FunctionTool<Record<string, never>, string> = {
  description: 'Read the browser time zone.',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
  handler: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
};

function zoneTools() {
  return createClientTools({
    pick_zone: ask<Record<string, never>, string>({
      description: 'Ask which time zone to use.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      render: ({ answer }) => (
        <fieldset className="trip-zone">
          <legend>Which city?</legend>
          <button type="button" onClick={() => answer('America/Los_Angeles')}>
            Portland
          </button>
          <button type="button" onClick={() => answer('America/New_York')}>
            New York
          </button>
        </fieldset>
      ),
    }),
  });
}

interface Selection {
  guide: string;
  variant: string;
}

function ReactGuide({ guide, variant }: Selection) {
  const tools = guide === 'client-tools';
  const [clientTools] = useState(zoneTools);
  const [lifetime] = useState(() => new AbortController());
  const [fake] = useState(() => {
    if (!tools) return createFakeAgentSession(messageConfig(variant));
    // In a connected app the adapter owns this call and its abort signal.
    const tool = variant === 'ask' ? clientTools.tools.pick_zone : browserZone;
    return createFakeAgentSession(
      toolConfig(variant, async (agent, id) => {
        const controller = new AbortController();
        const signal = AbortSignal.any([lifetime.signal, controller.signal]);
        agent.setStatus('running');
        const stop = agent.session.subscribe(() => {
          if (agent.session.getSnapshot().status !== 'running')
            controller.abort();
        });
        try {
          const value = await tool.handler({}, { signal });
          if (!signal.aborted)
            agent.session.clientTools?.resolve(id, { ok: true, value });
        } catch (error) {
          if (!agent.disposed)
            agent.session.clientTools?.resolve(id, {
              ok: false,
              error: signal.aborted ? 'Stopped' : String(error),
            });
        } finally {
          stop();
          if (!agent.disposed) agent.setStatus('idle');
        }
      })
    );
  });
  useEffect(() => {
    const unsubscribe = tools ? showResults(fake) : undefined;
    void fake.session.submit(question(variant));
    return () => {
      unsubscribe?.();
      lifetime.abort();
      void fake.session.dispose();
    };
  }, [fake, lifetime, tools, variant]);

  return (
    <div className="native react rich-guide">
      <Chat
        session={fake.session}
        generativeUi={formats[variant === 'a2ui' ? 'basic' : variant]}
        clientTools={tools ? clientTools : undefined}
      />
    </div>
  );
}

export default function RichGuide({
  guide,
  variant,
  framework,
}: Selection & { framework: 'react' | 'angular' }) {
  const Preview = framework === 'angular' ? AngularGuide : ReactGuide;
  return (
    <Suspense fallback={null}>
      <Preview key={guide + variant} guide={guide} variant={variant} />
    </Suspense>
  );
}
