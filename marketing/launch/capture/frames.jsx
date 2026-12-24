// Real React views, scripted messages and chart data for the release film.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { createMessageContent } from '@threadplane/content/messages';
import { renderMessage } from '../../../cockpit/chat/generative-ui/react/src/app';
import { dashboardSpec } from '../../../cockpit/chat/generative-ui/react/src/dashboard-spec';
import { message } from '../../../cockpit/chat/generative-ui/react/src/evidence.testing';
import { useState } from 'react';
import { ApprovalCard } from '@threadplane/react/chat';
import { createA2uiRuntime } from '@threadplane/a2ui';
import { foundationCatalogId } from '@threadplane/a2ui/foundation';
import { A2uiSurface } from '@threadplane/react/a2ui';
import { experimentalFoundation } from '@threadplane/react/a2ui/foundation';
import '../../../libs/react/src/a2ui/styles.css';
import '../../../libs/react/src/a2ui/foundation/styles.css';
import '@threadplane/react/chat/styles.css';
import '../../../cockpit/chat/generative-ui/react/src/styles.css';
import '../../../cockpit/chat/interrupts/react/src/styles.css';
import '../../../cockpit/shared/react-example.css';

const root = createRoot(document.getElementById('root'));
const trend = [76, 79, 77, 82, 80, 84.2].map((on_time_pct, i) => ({
  month: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'][i],
  on_time_pct,
}));
const spec = dashboardSpec({
  root: 'trend',
  elements: {
    trend: {
      type: 'line_chart',
      props: {
        title: 'On-time arrivals (%)',
        data: { $state: '/on_time_trend' },
        xKey: 'month',
        yKey: 'on_time_pct',
      },
    },
  },
});
// Use the React renderer and its real action dispatch for the booking shots.
const foundation = experimentalFoundation();
function Booking() {
  const [review, setReview] = useState(false);
  const [runtime] = useState(() => {
    const session = createA2uiRuntime({
      ...foundation.runtime,
      send(message) {
        if (message.action?.name === 'review') setReview(true);
      },
    });
    session.apply({
      version: '1.0',
      createSurface: {
        surfaceId: 'flight',
        catalogId: foundationCatalogId,
        dataModel: { fare: 450, nonstop: false },
        components: [
          {
            id: 'root',
            component: 'Card',
            title: 'Los Angeles → New York',
            variant: 'outlined',
            padding: 'roomy',
            spacing: 'medium',
            children: ['fare', 'nonstop', 'review'],
          },
          {
            id: 'fare',
            component: 'Slider',
            min: 200,
            max: 600,
            step: 25,
            value: { '@path': '/fare' },
            '@accessibility': { label: 'Maximum fare (USD)' },
          },
          {
            id: 'nonstop',
            component: 'Switch',
            label: 'Nonstop only',
            checked: { '@path': '/nonstop' },
          },
          {
            id: 'review',
            component: 'Button',
            labelText: 'Review flight',
            variant: 'filled',
            action: {
              event: {
                name: 'review',
                context: {
                  fare: { '@path': '/fare' },
                  nonstop: { '@path': '/nonstop' },
                },
              },
            },
          },
        ],
      },
    });
    return session;
  });
  const close = () => setReview(false);
  return (
    <div className="tp-chat" style={{ width: 440 }}>
      <A2uiSurface
        runtime={runtime}
        catalogs={foundation.catalogs}
        surfaceId="flight"
      />
      {review && (
        <ApprovalCard
          presentation="dialog"
          title="Book flight UA123 for $420?"
          onDismiss={close}
          actions={[
            { id: 'book', label: 'Book flight', onSelect: close },
            { id: 'cancel', label: 'Cancel', onSelect: close },
          ]}
        >
          Los Angeles → New York · 8:00 AM · Nonstop
        </ApprovalCard>
      )}
    </div>
  );
}

window.draw = (step) => {
  if (step === 'booking') return flushSync(() => root.render(<Booking />));
  const tools =
    step === 'tools'
      ? [
          {
            id: 'query',
            name: 'query_on_time_trend',
            status: 'complete',
            args: {},
            result: JSON.stringify(trend),
          },
        ]
      : [];
  const messages = [
    message('question', 'user', 'How often do flights arrive on time?'),
  ];
  const chunks = {
    start: 'In June,',
    stream: 'In June, **84.2%**',
    more: 'In June, **84.2%** of flights',
  };
  if (step !== 'prompt')
    messages.push(
      message(
        'response',
        'assistant',
        chunks[step] ?? 'In June, **84.2%** of flights arrived on time.',
        { toolCallIds: tools.map((t) => t.id) }
      )
    );
  const rows = createMessageContent().project({
    status: 'idle',
    messages,
    toolCalls: tools,
  });
  const view = {
    notices: [],
    dashboard: { on_time_trend: trend },
    busy: false,
    toolCalls: tools,
    surfaces: step === 'chart' ? [{ messageId: 'response', spec }] : [],
  };
  flushSync(() =>
    root.render(
      <div className="dashboard-demo tp-chat" style={{ padding: 0 }}>
        <div id="frame" style={{ padding: 20, background: 'white' }}>
          {rows.map((r) => (
            <div style={{ marginBottom: 16 }} key={r.id}>
              {renderMessage(r, view)}
            </div>
          ))}
        </div>
      </div>
    )
  );
};
