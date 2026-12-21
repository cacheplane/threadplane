// Real React views, scripted messages and chart data for the release film.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { createMessageContent } from '@threadplane/content/messages';
import { renderMessage } from '../../../cockpit/chat/generative-ui/react/src/app';
import { dashboardSpec } from '../../../cockpit/chat/generative-ui/react/src/dashboard-spec';
import { message } from '../../../cockpit/chat/generative-ui/react/src/evidence.testing';
import { InterruptsDemo } from '../../../cockpit/chat/interrupts/react/src/app';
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
const snapshot = {
  rows: [],
  activity: 'idle',
  busy: false,
  canSubmit: false,
  viewGeneration: 0,
  decision: {
    approval: {
      summary: 'Reserve this flight?',
      flight: {
        flight_number: 'UA123',
        airline: 'UA',
        from: 'LAX',
        to: 'JFK',
        depart_local: '08:00',
        aircraft: 'Boeing 787',
      },
    },
  },
};
window.fixture = {
  getSnapshot: () => snapshot,
  subscribe: () => () => {},
  dispose: () => {},
};
window.draw = (step) => {
  if (step === 'approve')
    return flushSync(() =>
      root.render(<InterruptsDemo connection={{}} onReady={() => {}} />)
    );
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
